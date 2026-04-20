import {
  applyPassiveTick,
  applyWorkShift,
  applySetProfession,
  applyTrainCombat,
  applyTrainGathering,
  applyBuyItem,
  applyEquipItem,
  applyUnequipItem,
  applyRest,
  applyOfferEmployment,
  applyAssignTeamMember,
  applyToggleTeamCombatReady,
} from "@/lib/services/EconomyService";
import { grantXp } from "@/lib/services/helpers";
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
    health: 50,
    notoriety: 0,
    jailUntil: 0,
    workerEnabled: false,
    workerLastTick: Date.now(),
    inventory: ["training_sword", "leather_vest"],
    equipped: { weaponId: "training_sword", armorId: "leather_vest" },
    eventLog: [],
    ...overrides,
  };
}

describe("EconomyService", () => {
  describe("applyWorkShift", () => {
    it("increases food, wood, and gold", () => {
      const player = makePlayer();
      const before = { ...player.resources };
      applyWorkShift(player);
      expect(player.resources.food).toBeGreaterThan(before.food);
      expect(player.resources.wood).toBeGreaterThan(before.wood);
      expect(player.resources.gold).toBeGreaterThan(before.gold);
    });

    it("grants XP", () => {
      const player = makePlayer();
      applyWorkShift(player);
      expect(player.xp).toBeGreaterThan(0);
    });

    it("throws when player is jailed", () => {
      const player = makePlayer({ jailUntil: Date.now() + 60_000 });
      expect(() => applyWorkShift(player)).toThrow(/jailed/i);
    });

    it("higher gathering skill yields more resources", () => {
      const low = makePlayer({ skills: { combat: 1, gathering: 1 } });
      const high = makePlayer({ skills: { combat: 1, gathering: 10 } });
      const beforeLow = { ...low.resources };
      const beforeHigh = { ...high.resources };
      applyWorkShift(low);
      applyWorkShift(high);
      expect(high.resources.gold - beforeHigh.gold).toBeGreaterThan(
        low.resources.gold - beforeLow.gold,
      );
    });

    it("farmer profession boosts food gains", () => {
      const laborer = makePlayer({ profession: "LABORER" as Player["profession"] });
      const farmer = makePlayer({ profession: "FARMER" as Player["profession"] });
      const beforeLaborer = { ...laborer.resources };
      const beforeFarmer = { ...farmer.resources };

      applyWorkShift(laborer);
      applyWorkShift(farmer);

      expect(farmer.resources.food - beforeFarmer.food).toBeGreaterThan(
        laborer.resources.food - beforeLaborer.food,
      );
    });
  });

  describe("applySetProfession", () => {
    it("changes profession when valid and resets mastery", () => {
      const player = makePlayer({ profession: "LABORER" as Player["profession"], professionXp: 30, professionMastery: 3 });
      applySetProfession(player, "MERCENARY");
      expect(player.profession).toBe("MERCENARY");
      expect(player.professionXp).toBe(0);
      expect(player.professionMastery).toBe(1);
    });

    it("throws for invalid profession", () => {
      const player = makePlayer();
      expect(() => applySetProfession(player, "KING")).toThrow(/invalid profession/i);
    });

    it("throws when switching to same profession", () => {
      const player = makePlayer({ profession: "LABORER" as Player["profession"] });
      expect(() => applySetProfession(player, "LABORER")).toThrow(/already in this profession/i);
    });
  });

  describe("profession mastery", () => {
    it("increments professionXp and recalculates mastery on each work shift", () => {
      const player = makePlayer({ profession: "FARMER" as Player["profession"], professionXp: 0, professionMastery: 1 });
      applyWorkShift(player);
      expect(player.professionXp).toBe(1);
      expect(player.professionMastery).toBe(1);
    });

    it("mastery level increases when threshold reached", () => {
      const player = makePlayer({ profession: "FARMER" as Player["profession"], professionXp: 9, professionMastery: 1 });
      applyWorkShift(player); // 10th shift → mastery 2
      expect(player.professionXp).toBe(10);
      expect(player.professionMastery).toBe(2);
    });

    it("mastery 5 farmer gets more food than mastery 1 farmer", () => {
      const m1 = makePlayer({ profession: "FARMER" as Player["profession"], professionXp: 0, professionMastery: 1, level: 20 });
      const m5 = makePlayer({ profession: "FARMER" as Player["profession"], professionXp: 100, professionMastery: 5, level: 20 });
      const before1 = m1.resources.food;
      const before5 = m5.resources.food;
      applyWorkShift(m1);
      applyWorkShift(m5);
      expect(m5.resources.food - before5).toBeGreaterThan(m1.resources.food - before1);
    });
  });

  describe("applyTrainCombat", () => {
    it("costs 1 food and increases combat skill", () => {
      const player = makePlayer({ resources: { food: 10, wood: 10, gold: 10 } });
      applyTrainCombat(player);
      expect(player.resources.food).toBe(9);
      expect(player.skills.combat).toBe(2);
    });

    it("throws when not enough food", () => {
      const player = makePlayer({ resources: { food: 0, wood: 10, gold: 10 } });
      expect(() => applyTrainCombat(player)).toThrow(/food/i);
    });

    it("throws when jailed", () => {
      const player = makePlayer({ jailUntil: Date.now() + 60_000 });
      expect(() => applyTrainCombat(player)).toThrow(/jailed/i);
    });
  });

  describe("applyTrainGathering", () => {
    it("costs 1 food and increases gathering skill", () => {
      const player = makePlayer({ resources: { food: 5, wood: 10, gold: 10 } });
      applyTrainGathering(player);
      expect(player.resources.food).toBe(4);
      expect(player.skills.gathering).toBe(2);
    });

    it("throws when not enough food", () => {
      const player = makePlayer({ resources: { food: 0, wood: 10, gold: 10 } });
      expect(() => applyTrainGathering(player)).toThrow(/food/i);
    });
  });

  describe("applyBuyItem", () => {
    it("deducts gold and adds item to inventory", () => {
      const player = makePlayer({ level: 3, resources: { food: 50, wood: 50, gold: 200 } });
      applyBuyItem(player, "raider_axe");
      expect(player.resources.gold).toBe(145); // 200 - 55
      expect(player.inventory).toContain("raider_axe");
    });

    it("throws for unknown item", () => {
      const player = makePlayer();
      expect(() => applyBuyItem(player, "nonexistent")).toThrow(/not found/i);
    });

    it("throws when not enough gold", () => {
      const player = makePlayer({ level: 3, resources: { food: 50, wood: 50, gold: 5 } });
      expect(() => applyBuyItem(player, "raider_axe")).toThrow(/gold/i);
    });

    it("throws when item already owned", () => {
      const player = makePlayer(); // already has training_sword
      expect(() => applyBuyItem(player, "training_sword")).toThrow(/already own/i);
    });

    it("throws when level too low", () => {
      const player = makePlayer({ level: 1, resources: { food: 50, wood: 50, gold: 200 } });
      expect(() => applyBuyItem(player, "war_hammer")).toThrow(/locked/i);
    });
  });

  describe("applyEquipItem", () => {
    it("equips an owned weapon", () => {
      const player = makePlayer({ inventory: ["training_sword", "raider_axe"] });
      applyEquipItem(player, "raider_axe");
      expect(player.equipped.weaponId).toBe("raider_axe");
    });

    it("throws when item not in inventory", () => {
      const player = makePlayer({ inventory: [] });
      expect(() => applyEquipItem(player, "training_sword")).toThrow(/do not own/i);
    });
  });

  describe("applyUnequipItem", () => {
    it("removes weapon from slot", () => {
      const player = makePlayer({ equipped: { weaponId: "training_sword" } });
      applyUnequipItem(player, "weapon");
      expect(player.equipped.weaponId).toBeUndefined();
    });

    it("removes armor from slot", () => {
      const player = makePlayer({ equipped: { armorId: "leather_vest" } });
      applyUnequipItem(player, "armor");
      expect(player.equipped.armorId).toBeUndefined();
    });

    it("throws for invalid slot", () => {
      const player = makePlayer();
      expect(() => applyUnequipItem(player, "head")).toThrow(/slot/i);
    });
  });

  describe("applyRest", () => {
    it("restores health", () => {
      const player = makePlayer({ health: 10, maxHealth: 100, level: 1 });
      applyRest(player);
      expect(player.health).toBeGreaterThan(10);
    });

    it("does not exceed maxHealth", () => {
      const player = makePlayer({ health: 98, maxHealth: 100, level: 1 });
      applyRest(player);
      expect(player.health).toBeLessThanOrEqual(100);
    });

    it("HOLYMEN receive extra healing", () => {
      const viking = makePlayer({ faction: "VIKINGS", health: 1, level: 1 });
      const holyman = makePlayer({ faction: "HOLYMEN", health: 1, level: 1 });
      applyRest(viking);
      applyRest(holyman);
      expect(holyman.health).toBeGreaterThan(viking.health);
    });
  });

  describe("applyPassiveTick", () => {
    it("restores baseline resources when all core resources are critically low", () => {
      const now = Date.now();
      const player = makePlayer({
        resources: { food: 1, wood: 0, gold: 2 },
        workerEnabled: false,
        workerLastTick: now,
      });

      applyPassiveTick(player, now);

      expect(player.resources.food).toBe(10);
      expect(player.resources.wood).toBe(8);
      expect(player.resources.gold).toBe(10);
    });

    it("does not apply recovery when only one resource is low", () => {
      const now = Date.now();
      const player = makePlayer({
        resources: { food: 2, wood: 20, gold: 20 },
        workerEnabled: false,
        workerLastTick: now,
      });

      applyPassiveTick(player, now);

      expect(player.resources.food).toBe(2);
      expect(player.resources.wood).toBe(20);
      expect(player.resources.gold).toBe(20);
    });

    it("applies team payroll and passive output", () => {
      const now = Date.now();
      const player = makePlayer({
        resources: { food: 0, wood: 0, gold: 200 },
        teamMembers: [
          {
            id: "tm-1",
            name: "Hired Scout",
            faction: "VIKINGS",
            level: 3,
            source: "RIVAL",
            wagePerDay: 60,
            role: "MILITARY_TRAINING",
            combatSkill: 2,
            workerSkill: 2,
            maxHealth: 60,
            health: 60,
            status: "ACTIVE",
            combatReady: false,
            combatTrainingProgress: 0,
            workerTrainingProgress: 0,
            joinedAt: now,
          },
        ],
        teamLastTick: now,
      });

      const skillBefore = player.teamMembers?.[0].combatSkill ?? 0;
      applyPassiveTick(player, now + 30 * 60 * 1000);

      expect(player.resources.gold).toBeLessThan(200);
      expect((player.teamMembers?.[0].combatSkill ?? 0)).toBeGreaterThan(skillBefore);
    });
  });

  describe("employment actions", () => {
    it("can hire a rival with a strong wage offer", () => {
      const player = makePlayer({ teamMembers: [] });
      const originalRandom = Math.random;
      Math.random = () => 0.01;

      try {
        applyOfferEmployment(player, {
          targetType: "RIVAL",
          targetId: "rival-einar",
          wagePerDay: 200,
        });
      } finally {
        Math.random = originalRandom;
      }

      expect((player.teamMembers ?? []).length).toBeGreaterThan(0);
    });

    it("reassigns a team member role", () => {
      const player = makePlayer({
        teamMembers: [
          {
            id: "tm-2",
            name: "Mercenary",
            faction: "HOLYMEN",
            level: 2,
            source: "RIVAL",
            wagePerDay: 30,
            role: "PASSIVE_INCOME",
            combatSkill: 2,
            workerSkill: 2,
            maxHealth: 56,
            health: 56,
            status: "ACTIVE",
            combatReady: false,
            combatTrainingProgress: 0,
            workerTrainingProgress: 0,
            joinedAt: Date.now(),
          },
        ],
      });

      applyAssignTeamMember(player, "tm-2", "MILITARY_TRAINING");
      expect(player.teamMembers?.[0].role).toBe("MILITARY_TRAINING");
    });

    it("toggles combat-ready flag for active members", () => {
      const player = makePlayer({
        teamMembers: [
          {
            id: "tm-3",
            name: "Raider",
            faction: "VIKINGS",
            level: 2,
            source: "RIVAL",
            wagePerDay: 22,
            role: "MILITARY_TRAINING",
            combatSkill: 3,
            workerSkill: 2,
            maxHealth: 56,
            health: 56,
            status: "ACTIVE",
            combatReady: false,
            combatTrainingProgress: 0,
            workerTrainingProgress: 0,
            joinedAt: Date.now(),
          },
        ],
      });

      applyToggleTeamCombatReady(player, "tm-3");
      expect(player.teamMembers?.[0].combatReady).toBe(true);
    });
  });
});

describe("helpers.grantXp", () => {
  it("accumulates XP below threshold", () => {
    const player = makePlayer({ xp: 0, xpToNext: 100 });
    grantXp(player, 50);
    expect(player.xp).toBe(50);
    expect(player.level).toBe(1);
  });

  it("levels up when XP threshold crossed", () => {
    const player = makePlayer({ xp: 90, xpToNext: 100 });
    grantXp(player, 20);
    expect(player.level).toBe(2);
    expect(player.xp).toBe(10);
  });

  it("can level up multiple times from a large XP grant", () => {
    const player = makePlayer({ xp: 0, xpToNext: 100 });
    grantXp(player, 500);
    expect(player.level).toBeGreaterThan(2);
  });

  it("raises stat totals on level up", () => {
    const player = makePlayer({ xp: 99, xpToNext: 100 });
    const strengthBefore = player.stats.strength;
    grantXp(player, 5);
    expect(player.stats.strength).toBeGreaterThan(strengthBefore);
  });
});
