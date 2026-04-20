import { create } from "zustand";

export type Faction = "VIKINGS" | "HOLYMEN";

export type ActionType =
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
  allies: Array<{
    memberId: string;
    name: string;
    combatSkill: number;
    attack: number;
    hp: number;
    maxHp: number;
    alive: boolean;
  }>;
  roundLog: RoundResult[];
}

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
  name: string;
  faction: Faction;
  profession?: "LABORER" | "FARMER" | "WOODCUTTER" | "MERCENARY";
  professionXp?: number;
  professionMastery?: number;
  stats: {
    strength: number;
    agility: number;
    endurance: number;
  };
  skills: {
    combat: number;
    gathering: number;
  };
  resources: {
    food: number;
    wood: number;
    gold: number;
  };
  level: number;
  xp: number;
  xpToNext: number;
  maxHealth: number;
  health: number;
  notoriety: number;
  jailUntil: number;
  workerEnabled: boolean;
  inventory: string[];
  equipped: {
    weaponId?: string;
    armorId?: string;
  };
  eventLog: string[];
  pvp?: {
    wins: number;
    losses: number;
    streak: number;
    bestStreak: number;
    recent: Array<{
      id: string;
      at: number;
      opponentName: string;
      opponentFaction: Faction;
      opponentLevel: number;
      outcome: "WIN" | "LOSS";
      rounds: number;
      xpDelta: number;
      goldDelta: number;
    }>;
  };
  dailyObjectives?: {
    dayKey: string;
    objectives: Array<{
      id: string;
      title: string;
      description: string;
      target: number;
      progress: number;
      claimed: boolean;
      reward: {
        xp: number;
        gold: number;
        food: number;
        wood: number;
      };
    }>;
  };
  dailyStreak?: {
    current: number;
    best: number;
    lastActiveDay?: string;
    lastRewardDay?: string;
  };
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
}

export interface PendingPvp {
  id: string;
  rivalId: string;
  resolveAt: number;
}

export interface GameState {
  player: Player;
  availableShopItems: Item[];
  pendingPvp: PendingPvp[];
  activeCombat: ActiveCombat | null;
  rivals: Rival[];
  now: number;
}

interface SessionUser {
  id: string;
  email: string;
}

interface ApiError {
  error: string;
}

async function readJsonOrThrow<T>(response: Response): Promise<T> {
  const data = (await response.json()) as T | ApiError;
  if (!response.ok) {
    throw new Error((data as ApiError).error ?? "Request failed.");
  }
  return data as T;
}

interface CreateCharacterInput {
  name: string;
  faction: Faction;
  stats: {
    strength: number;
    agility: number;
    endurance: number;
  };
}

interface CredentialsInput {
  email: string;
  password: string;
}

interface GameStore {
  sessionUser: SessionUser | null;
  state: GameState | null;
  busy: boolean;
  error: string | null;
  setError: (message: string | null) => void;
  loadSession: () => Promise<void>;
  login: (input: CredentialsInput) => Promise<void>;
  register: (input: CredentialsInput) => Promise<void>;
  logout: () => Promise<void>;
  refresh: (silent?: boolean) => Promise<void>;
  createCharacter: (input: CreateCharacterInput) => Promise<void>;
  runAction: (action: ActionType, payload?: Record<string, unknown>) => Promise<void>;
}

export const useGameStore = create<GameStore>((set, get) => ({
  sessionUser: null,
  state: null,
  busy: false,
  error: null,

  setError: (message) => set({ error: message }),

  loadSession: async () => {
    try {
      const response = await fetch("/api/auth/session");
      if (!response.ok) {
        set({ sessionUser: null, state: null });
        return;
      }
      const data = (await response.json()) as { user: SessionUser };
      set({ sessionUser: data.user, error: null });
    } catch {
      set({ sessionUser: null, state: null });
    }
  },

  login: async (input) => {
    set({ busy: true });
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await readJsonOrThrow<{ user: SessionUser }>(response);
      set({ sessionUser: data.user, state: null, error: null });
      await get().refresh(true);
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "Login failed." });
    } finally {
      set({ busy: false });
    }
  },

  register: async (input) => {
    set({ busy: true });
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await readJsonOrThrow<{ user: SessionUser }>(response);
      set({ sessionUser: data.user, state: null, error: null });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "Registration failed." });
    } finally {
      set({ busy: false });
    }
  },

  logout: async () => {
    set({ busy: true });
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      set({ busy: false, sessionUser: null, state: null, error: null });
    }
  },

  refresh: async (silent = false) => {
    const { sessionUser } = get();
    if (!sessionUser) {
      return;
    }

    if (!silent) {
      set({ busy: true });
    }

    try {
      const response = await fetch("/api/game/state");
      const data = await readJsonOrThrow<GameState>(response);
      set({ state: data, error: null });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "Failed to load game state." });
    } finally {
      if (!silent) {
        set({ busy: false });
      }
    }
  },

  createCharacter: async (input) => {
    set({ busy: true });

    try {
      const response = await fetch("/api/game/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = await readJsonOrThrow<GameState>(response);

      set({ state: data, error: null });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "Character creation failed." });
    } finally {
      set({ busy: false });
    }
  },

  runAction: async (action, payload) => {
    if (!get().sessionUser) {
      return;
    }

    set({ busy: true });

    try {
      const response = await fetch("/api/game/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, payload }),
      });
      const data = await readJsonOrThrow<GameState>(response);
      set({ state: data, error: null });
    } catch (error) {
      set({ error: error instanceof Error ? error.message : "Action failed." });
    } finally {
      set({ busy: false });
    }
  },
}));
