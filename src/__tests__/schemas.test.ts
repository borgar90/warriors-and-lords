import { CreateCharacterSchema, GameActionSchema, formatZodError } from "@/lib/schemas";

describe("CreateCharacterSchema", () => {
  const valid = {
    name: "Gunnar",
    faction: "VIKINGS",
    stats: { strength: 8, agility: 8, endurance: 8 },
  };

  it("accepts valid input", () => {
    const result = CreateCharacterSchema.safeParse(valid);
    expect(result.success).toBe(true);
  });

  it("rejects name shorter than 2 chars", () => {
    const result = CreateCharacterSchema.safeParse({ ...valid, name: "A" });
    expect(result.success).toBe(false);
  });

  it("rejects name longer than 24 chars", () => {
    const result = CreateCharacterSchema.safeParse({ ...valid, name: "A".repeat(25) });
    expect(result.success).toBe(false);
  });

  it("rejects invalid faction", () => {
    const result = CreateCharacterSchema.safeParse({ ...valid, faction: "ORCS" });
    expect(result.success).toBe(false);
  });

  it("rejects stats below minimum", () => {
    const result = CreateCharacterSchema.safeParse({
      ...valid,
      stats: { strength: 2, agility: 8, endurance: 8 },
    });
    expect(result.success).toBe(false);
  });

  it("rejects stats above maximum", () => {
    const result = CreateCharacterSchema.safeParse({
      ...valid,
      stats: { strength: 13, agility: 8, endurance: 8 },
    });
    expect(result.success).toBe(false);
  });

  it("rejects missing stats object", () => {
    const result = CreateCharacterSchema.safeParse({ name: "Test", faction: "VIKINGS" });
    expect(result.success).toBe(false);
  });
});

describe("GameActionSchema", () => {
  it("accepts TRAIN_COMBAT", () => {
    const r = GameActionSchema.safeParse({ action: "TRAIN_COMBAT" });
    expect(r.success).toBe(true);
  });

  it("accepts PVE_FIGHT with valid tier", () => {
    const r = GameActionSchema.safeParse({ action: "PVE_FIGHT", payload: { enemyTier: 2 } });
    expect(r.success).toBe(true);
  });

  it("accepts PVE_FIGHT without payload (optional)", () => {
    const r = GameActionSchema.safeParse({ action: "PVE_FIGHT" });
    expect(r.success).toBe(true);
  });

  it("rejects PVE_FIGHT with tier out of range", () => {
    const r = GameActionSchema.safeParse({ action: "PVE_FIGHT", payload: { enemyTier: 5 } });
    expect(r.success).toBe(false);
  });

  it("accepts PVP_CHALLENGE with rivalId", () => {
    const r = GameActionSchema.safeParse({ action: "PVP_CHALLENGE", payload: { rivalId: "rival-einar" } });
    expect(r.success).toBe(true);
  });

  it("rejects PVP_CHALLENGE without rivalId", () => {
    const r = GameActionSchema.safeParse({ action: "PVP_CHALLENGE" });
    expect(r.success).toBe(false);
  });

  it("accepts BUY_ITEM with itemId", () => {
    const r = GameActionSchema.safeParse({ action: "BUY_ITEM", payload: { itemId: "raider_axe" } });
    expect(r.success).toBe(true);
  });

  it("rejects EQUIP_ITEM without payload", () => {
    const r = GameActionSchema.safeParse({ action: "EQUIP_ITEM" });
    expect(r.success).toBe(false);
  });

  it("accepts UNEQUIP_ITEM with valid slot", () => {
    const r = GameActionSchema.safeParse({ action: "UNEQUIP_ITEM", payload: { slot: "weapon" } });
    expect(r.success).toBe(true);
  });

  it("rejects UNEQUIP_ITEM with invalid slot", () => {
    const r = GameActionSchema.safeParse({ action: "UNEQUIP_ITEM", payload: { slot: "head" } });
    expect(r.success).toBe(false);
  });

  it("rejects unknown action", () => {
    const r = GameActionSchema.safeParse({ action: "HACK_DATABASE" });
    expect(r.success).toBe(false);
  });

  it("rejects missing action", () => {
    const r = GameActionSchema.safeParse({});
    expect(r.success).toBe(false);
  });

  it("accepts CLAIM_DAILY_OBJECTIVE with objectiveId", () => {
    const r = GameActionSchema.safeParse({
      action: "CLAIM_DAILY_OBJECTIVE",
      payload: { objectiveId: "daily_work_shifts" },
    });
    expect(r.success).toBe(true);
  });

  it("rejects CLAIM_DAILY_OBJECTIVE without payload", () => {
    const r = GameActionSchema.safeParse({ action: "CLAIM_DAILY_OBJECTIVE" });
    expect(r.success).toBe(false);
  });

  it("accepts SET_PROFESSION with valid profession", () => {
    const r = GameActionSchema.safeParse({
      action: "SET_PROFESSION",
      payload: { profession: "FARMER" },
    });
    expect(r.success).toBe(true);
  });

  it("rejects SET_PROFESSION with invalid profession", () => {
    const r = GameActionSchema.safeParse({
      action: "SET_PROFESSION",
      payload: { profession: "KING" },
    });
    expect(r.success).toBe(false);
  });
});

describe("formatZodError", () => {
  it("returns a non-empty string for a failed parse", () => {
    const result = CreateCharacterSchema.safeParse({ name: "X" });
    expect(result.success).toBe(false);
    if (!result.success) {
      const msg = formatZodError(result.error);
      expect(typeof msg).toBe("string");
      expect(msg.length).toBeGreaterThan(0);
    }
  });
});
