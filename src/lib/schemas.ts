import { z } from "zod";

const FactionSchema = z.enum(["VIKINGS", "HOLYMEN"]);

const PlayerStatsSchema = z.object({
  strength: z.number().int().min(3).max(12),
  agility: z.number().int().min(3).max(12),
  endurance: z.number().int().min(3).max(12),
});

export const CreateCharacterSchema = z.object({
  name: z.string().min(2).max(24).trim(),
  faction: FactionSchema,
  stats: PlayerStatsSchema,
});

export type CreateCharacterInput = z.infer<typeof CreateCharacterSchema>;

// Per-action payload schemas — only the fields each action needs
const TrainCombatSchema = z.object({ action: z.literal("TRAIN_COMBAT") });
const TrainGatheringSchema = z.object({ action: z.literal("TRAIN_GATHERING") });
const WorkShiftSchema = z.object({ action: z.literal("WORK_SHIFT") });
const ToggleWorkerSchema = z.object({ action: z.literal("TOGGLE_WORKER") });
const SetProfessionSchema = z.object({
  action: z.literal("SET_PROFESSION"),
  payload: z.object({ profession: z.enum(["LABORER", "FARMER", "WOODCUTTER", "MERCENARY"]) }),
});
const RestSchema = z.object({ action: z.literal("REST") });
const ClaimDailyObjectiveSchema = z.object({
  action: z.literal("CLAIM_DAILY_OBJECTIVE"),
  payload: z.object({ objectiveId: z.string().min(1) }),
});

const PveFightSchema = z.object({
  action: z.literal("PVE_FIGHT"),
  payload: z
    .object({ enemyTier: z.number().int().min(1).max(3).optional() })
    .optional(),
});

const PvpChallengeSchema = z.object({
  action: z.literal("PVP_CHALLENGE"),
  payload: z.object({ rivalId: z.string().min(1) }),
});

const BuyItemSchema = z.object({
  action: z.literal("BUY_ITEM"),
  payload: z.object({ itemId: z.string().min(1) }),
});

const EquipItemSchema = z.object({
  action: z.literal("EQUIP_ITEM"),
  payload: z.object({ itemId: z.string().min(1) }),
});

const UnequipItemSchema = z.object({
  action: z.literal("UNEQUIP_ITEM"),
  payload: z.object({ slot: z.enum(["weapon", "armor"]) }),
});

const PveStartCombatSchema = z.object({
  action: z.literal("PVE_START_COMBAT"),
  payload: z.object({
    tierId: z.number().int().min(1).max(3),
    terrain: z.enum(["HIGH_GROUND", "FOREST", "OPEN_FIELD", "RUINS", "RIVER"]),
  }),
});

const PveCombatRoundSchema = z.object({
  action: z.literal("PVE_COMBAT_ROUND"),
  payload: z.object({
    combatId: z.string().min(1),
    playerAction: z.enum(["STRIKE", "POWER_STRIKE", "FEINT", "PARRY", "DODGE"]),
    targetZone: z.enum(["HEAD", "TORSO", "ARMS", "LEGS"]),
  }),
});

const PveAbortCombatSchema = z.object({
  action: z.literal("PVE_ABORT_COMBAT"),
  payload: z.object({}),
});

const OfferEmploymentSchema = z.object({
  action: z.literal("OFFER_EMPLOYMENT"),
  payload: z.object({
    targetType: z.enum(["RIVAL", "PROSPECT"]),
    targetId: z.string().min(1),
    wagePerDay: z.number().int().min(1).max(9999),
  }),
});

const AssignTeamMemberSchema = z.object({
  action: z.literal("ASSIGN_TEAM_MEMBER"),
  payload: z.object({
    memberId: z.string().min(1),
    role: z.enum(["PASSIVE_INCOME", "MILITARY_TRAINING"]),
  }),
});

const ToggleTeamCombatReadySchema = z.object({
  action: z.literal("TOGGLE_TEAM_COMBAT_READY"),
  payload: z.object({
    memberId: z.string().min(1),
  }),
});

const ReleaseTeamMemberSchema = z.object({
  action: z.literal("RELEASE_TEAM_MEMBER"),
  payload: z.object({
    memberId: z.string().min(1),
  }),
});

export const GameActionSchema = z.discriminatedUnion("action", [
  TrainCombatSchema,
  TrainGatheringSchema,
  WorkShiftSchema,
  ToggleWorkerSchema,
  SetProfessionSchema,
  RestSchema,
  ClaimDailyObjectiveSchema,
  PveFightSchema,
  PveStartCombatSchema,
  PveCombatRoundSchema,
  PveAbortCombatSchema,
  OfferEmploymentSchema,
  AssignTeamMemberSchema,
  ToggleTeamCombatReadySchema,
  ReleaseTeamMemberSchema,
  PvpChallengeSchema,
  BuyItemSchema,
  EquipItemSchema,
  UnequipItemSchema,
]);

export type GameActionInput = z.infer<typeof GameActionSchema>;

/** Formats Zod validation errors into a human-readable string. */
export function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
}
