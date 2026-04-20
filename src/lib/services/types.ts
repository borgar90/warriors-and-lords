export type Faction = "VIKINGS" | "HOLYMEN";

export type GameActionType =
  | "TRAIN_COMBAT"
  | "TRAIN_GATHERING"
  | "WORK_SHIFT"
  | "TOGGLE_WORKER"
  | "SET_PROFESSION"
  | "PVE_FIGHT"
  | "PVE_START_COMBAT"
  | "PVE_COMBAT_ROUND"
  | "PVE_ABORT_COMBAT"
  | "OFFER_EMPLOYMENT"
  | "ASSIGN_TEAM_MEMBER"
  | "TOGGLE_TEAM_COMBAT_READY"
  | "RELEASE_TEAM_MEMBER"
  | "PVP_CHALLENGE"
  | "BUY_ITEM"
  | "EQUIP_ITEM"
  | "UNEQUIP_ITEM"
  | "REST"
  | "CLAIM_DAILY_OBJECTIVE";

export type CombatAction = "STRIKE" | "POWER_STRIKE" | "FEINT" | "PARRY" | "DODGE";
export type TargetZone = "HEAD" | "TORSO" | "ARMS" | "LEGS";
export type Terrain = "HIGH_GROUND" | "FOREST" | "OPEN_FIELD" | "RUINS" | "RIVER";

export interface RoundResult {
  round: number;
  playerAction: CombatAction;
  targetZone: TargetZone;
  enemyAction: CombatAction;
  playerDamageDealt: number;
  enemyDamageDealt: number;
  playerHpAfter: number;
  enemyHpAfter: number;
  playerStaminaAfter: number;
  zoneEffect: string | null;
  staminaExhausted: boolean;
  combatEnded: boolean;
  winner: "PLAYER" | "ENEMY" | null;
  xpGained: number;
  goldGained: number;
  woodGained: number;
  allyDamageDealt: number;
  allyDamageTaken: number;
  allyCasualties: string[];
  allyWounded: string[];
}

export interface ActiveCombatAlly {
  memberId: string;
  name: string;
  combatSkill: number;
  attack: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface ActiveCombat {
  id: string;
  playerId: string;
  tierId: number;
  terrain: Terrain;
  round: number;
  enemyName: string;
  enemyLevel: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyAttack: number;
  enemyDefense: number;
  enemyArmorBroken: boolean;
  enemySlowedRounds: number;
  playerHpSnapshot: number;
  playerStamina: number;
  playerMaxStamina: number;
  playerDisarmedRounds: number;
  playerSlowedRounds: number;
  allies: ActiveCombatAlly[];
  roundLog: RoundResult[];
}

export interface PlayerStats {
  strength: number;
  agility: number;
  endurance: number;
}

export interface Skills {
  combat: number;
  gathering: number;
}

export type Profession = "LABORER" | "FARMER" | "WOODCUTTER" | "MERCENARY";

export interface Resources {
  food: number;
  wood: number;
  gold: number;
}

export interface EquipmentSlots {
  weaponId?: string;
  armorId?: string;
}

export interface PvpHistoryEntry {
  id: string;
  at: number;
  opponentName: string;
  opponentFaction: Faction;
  opponentLevel: number;
  outcome: "WIN" | "LOSS";
  rounds: number;
  xpDelta: number;
  goldDelta: number;
}

export interface PvpProfile {
  wins: number;
  losses: number;
  streak: number;
  bestStreak: number;
  recent: PvpHistoryEntry[];
}

export interface DailyObjectiveReward {
  xp: number;
  gold: number;
  food: number;
  wood: number;
}

export interface DailyObjective {
  id: string;
  title: string;
  description: string;
  target: number;
  progress: number;
  claimed: boolean;
  reward: DailyObjectiveReward;
}

export interface DailyObjectiveState {
  dayKey: string;
  objectives: DailyObjective[];
}

export interface DailyStreakState {
  current: number;
  best: number;
  lastActiveDay?: string;
  lastRewardDay?: string;
}

export type TeamRole = "PASSIVE_INCOME" | "MILITARY_TRAINING";
export type TeamMemberStatus = "ACTIVE" | "WOUNDED";

export interface TeamMember {
  id: string;
  name: string;
  faction: Faction;
  level: number;
  source: "RIVAL" | "PVE_YIELD";
  wagePerDay: number;
  role: TeamRole;
  combatSkill: number;
  workerSkill: number;
  maxHealth: number;
  health: number;
  status: TeamMemberStatus;
  woundedUntil?: number;
  combatReady: boolean;
  combatTrainingProgress: number;
  workerTrainingProgress: number;
  joinedAt: number;
}

export interface RecruitProspect {
  id: string;
  name: string;
  faction: Faction;
  level: number;
  source: "RIVAL" | "PVE_YIELD";
  availableUntil: number;
}

export interface Item {
  id: string;
  name: string;
  slot: "weapon" | "armor";
  attack: number;
  defense: number;
  health: number;
  costGold: number;
  requiredLevel: number;
}

export interface Player {
  id: string;
  ownerUserId?: string;
  name: string;
  faction: Faction;
  profession?: Profession;
  professionXp?: number;
  professionMastery?: number;
  stats: PlayerStats;
  skills: Skills;
  resources: Resources;
  level: number;
  xp: number;
  xpToNext: number;
  maxHealth: number;
  health: number;
  notoriety: number;
  jailUntil: number;
  workerEnabled: boolean;
  workerLastTick: number;
  inventory: string[];
  equipped: EquipmentSlots;
  eventLog: string[];
  pvp?: PvpProfile;
  dailyObjectives?: DailyObjectiveState;
  dailyStreak?: DailyStreakState;
  teamMembers?: TeamMember[];
  recruitProspects?: RecruitProspect[];
  teamLastTick?: number;
  teamPayrollCarry?: number;
  teamTrainingProgress?: number;
}

export interface Rival {
  id: string;
  name: string;
  faction: Faction;
  level: number;
  stats: PlayerStats;
  combatSkill: number;
  weaponId?: string;
  armorId?: string;
}

export interface PendingPvp {
  id: string;
  playerId: string;
  rivalId: string;
  resolveAt: number;
}

export interface BattleResult {
  winner: "PLAYER" | "ENEMY";
  rounds: number;
  playerHpLeft: number;
  enemyHpLeft: number;
}

export interface EngineState {
  players: Record<string, Player>;
  pendingPvp: Record<string, PendingPvp>;
  activeCombats: Record<string, ActiveCombat>;
  rivals: Rival[];
}

export interface PublicPlayerState {
  player: Player;
  availableShopItems: Item[];
  pendingPvp: PendingPvp[];
  activeCombat: ActiveCombat | null;
  rivals: Rival[];
  now: number;
}
