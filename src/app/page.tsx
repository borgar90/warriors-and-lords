"use client";

import { useEffect, useMemo, useState } from "react";
import { type Faction, useGameStore } from "@/lib/useGameStore";
import CombatOverlay from "./components/CombatOverlay";
import { NpcAvatar, getNpcAvatarSrc } from "./components/NpcAvatar";

function displayFactionName(faction: Faction): string {
  return faction === "VIKINGS" ? "Vikings" : "Holymen";
}

function factionBonusText(faction: Faction): string {
  return faction === "VIKINGS"
    ? "+10% attack in combat"
    : "Health regeneration and stronger rest healing";
}

function secondsUntil(ts: number, now: number): number {
  return Math.max(0, Math.ceil((ts - now) / 1000));
}

const STAT_KEYS = ["strength", "agility", "endurance"] as const;
type StatKey = (typeof STAT_KEYS)[number];

type LeaderboardCategory = "overall" | "pvp" | "economy";
type MenuView =
  | "dashboard"
  | "team"
  | "inventory"
  | "objectives"
  | "pvp"
  | "leaderboard"
  | "events";

interface LeaderboardEntry {
  rank: number;
  playerId: string;
  name: string;
  faction: string;
  profession: string | undefined;
  level: number;
  xp: number;
  gold: number;
  pvpWins: number;
  pvpLosses: number;
  professionMastery: number;
  score: number;
}

const PROFESSION_LABELS = {
  LABORER: "Laborer",
  FARMER: "Farmer",
  WOODCUTTER: "Woodcutter",
  MERCENARY: "Mercenary",
} as const;

export default function Home() {
  const sessionUser = useGameStore((s) => s.sessionUser);
  const state = useGameStore((s) => s.state);
  const busy = useGameStore((s) => s.busy);
  const error = useGameStore((s) => s.error);
  const setError = useGameStore((s) => s.setError);
  const loadSession = useGameStore((s) => s.loadSession);
  const login = useGameStore((s) => s.login);
  const register = useGameStore((s) => s.register);
  const logout = useGameStore((s) => s.logout);
  const refresh = useGameStore((s) => s.refresh);
  const createCharacterAction = useGameStore((s) => s.createCharacter);
  const runAction = useGameStore((s) => s.runAction);

  const [name, setName] = useState("Wanderer");
  const [faction, setFaction] = useState<Faction>("VIKINGS");
  const [stats, setStats] = useState({ strength: 6, agility: 6, endurance: 6 });
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [selectedTier, setSelectedTier] = useState<1 | 2 | 3>(1);
  const [combatOpen, setCombatOpen] = useState(false);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [leaderboardError, setLeaderboardError] = useState<string | null>(null);
  const [leaderboardCategory, setLeaderboardCategory] = useState<LeaderboardCategory>("overall");
  const [offerWageById, setOfferWageById] = useState<Record<string, string>>({});
  const [activeView, setActiveView] = useState<MenuView>("dashboard");

  const menuItems: Array<{ id: MenuView; label: string }> = [
    { id: "dashboard", label: "Operations" },
    { id: "team", label: "Team" },
    { id: "inventory", label: "Inventory" },
    { id: "objectives", label: "Objectives" },
    { id: "pvp", label: "PvP" },
    { id: "leaderboard", label: "Leaderboard" },
    { id: "events", label: "Event Log" },
  ];

  const statTotal = stats.strength + stats.agility + stats.endurance;
  const remainingPoints = 24 - statTotal;

  function adjustStat(key: StatKey, delta: number): void {
    setStats((prev) => {
      const current = prev[key];
      const next = current + delta;
      if (next < 3 || next > 12) {
        return prev;
      }

      const prevTotal = prev.strength + prev.agility + prev.endurance;
      const nextTotal = prevTotal + delta;
      if (nextTotal > 24 || nextTotal < 12) {
        return prev;
      }

      return {
        ...prev,
        [key]: next,
      };
    });
  }

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  useEffect(() => {
    if (!sessionUser) {
      return;
    }

    let isMounted = true;

    const fetchLeaderboard = async (silent = false): Promise<void> => {
      if (!silent) {
        setLeaderboardLoading(true);
      }
      try {
        const response = await fetch(`/api/game/leaderboard?category=${leaderboardCategory}`);
        const data = (await response.json()) as { entries?: LeaderboardEntry[]; error?: string };

        if (!response.ok) {
          throw new Error(data.error ?? "Failed to load leaderboard.");
        }

        if (isMounted) {
          setLeaderboard(Array.isArray(data.entries) ? data.entries : []);
          setLeaderboardError(null);
        }
      } catch (err) {
        if (isMounted) {
          setLeaderboardError(err instanceof Error ? err.message : "Failed to load leaderboard.");
        }
      } finally {
        if (isMounted && !silent) {
          setLeaderboardLoading(false);
        }
      }
    };

    void fetchLeaderboard();
    const interval = window.setInterval(() => {
      void fetchLeaderboard(true);
    }, 15000);

    return () => {
      isMounted = false;
      window.clearInterval(interval);
    };
  }, [sessionUser, leaderboardCategory]);

  useEffect(() => {
    if (!sessionUser) {
      return;
    }

    const initialLoad = window.setTimeout(() => {
      void refresh();
    }, 0);

    const timer = window.setInterval(() => {
      void refresh(true);
    }, 5000);

    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
    };
  }, [sessionUser, refresh]);

  async function handleRegister(): Promise<void> {
    if (!email || !password) {
      setError("Email and password are required.");
      return;
    }
    await register({ email, password });
  }

  async function handleLogin(): Promise<void> {
    if (!email || !password) {
      setError("Email and password are required.");
      return;
    }
    await login({ email, password });
  }

  async function createCharacter(): Promise<void> {
    if (name.trim().length < 2) {
      setError("Name must have at least 2 characters.");
      return;
    }
    if (statTotal < 12 || statTotal > 24) {
      setError("Total stats must be between 12 and 24.");
      return;
    }

    await createCharacterAction({
      name,
      faction,
      stats,
    });
  }

  const itemById = useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        name: string;
        slot: "weapon" | "armor";
        attack: number;
        defense: number;
        health: number;
        costGold: number;
        requiredLevel: number;
      }
    >();
    if (!state) {
      return map;
    }
    state.availableShopItems.forEach((item) => {
      map.set(item.id, item);
    });
    return map;
  }, [state]);

  const getOfferWage = (id: string, fallbackLevel: number): number => {
    const raw = offerWageById[id];
    if (!raw) return Math.max(8, fallbackLevel * 3);
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return Math.max(8, fallbackLevel * 3);
    return Math.max(1, Math.floor(parsed));
  };

  if (!sessionUser) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-3xl flex-col px-4 py-8 sm:px-6 sm:py-12">
        <section className="rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-2xl backdrop-blur-md sm:p-8">
          <p className="text-sm uppercase tracking-[0.18em] text-slate-500">Warriors & Lords</p>
          <h1 className="mt-2 text-3xl font-semibold text-slate-900 sm:text-4xl">Sign In To Play</h1>
          <p className="mt-3 text-sm text-slate-600 sm:text-base">
            Sprint 1 auth is now enabled. Register a new account or login with an existing one.
          </p>

          <div className="mt-6 grid gap-4">
            <label className="flex flex-col gap-2">
              <span className="text-sm text-slate-600">Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-amber-300"
              />
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm text-slate-600">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-amber-300"
              />
            </label>
          </div>

          {error && <p className="mt-3 text-sm text-red-300">{error}</p>}

          <div className="mt-5 flex gap-3">
            <button
              onClick={() => void handleRegister()}
              disabled={busy}
              className="rounded-lg bg-amber-300 px-5 py-2.5 font-semibold text-black transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? "Working..." : "Register"}
            </button>
            <button
              onClick={() => void handleLogin()}
              disabled={busy}
              className="rounded-lg border border-slate-300 px-5 py-2.5 font-semibold text-slate-900 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? "Working..." : "Login"}
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (!state) {
    return (
      <main className="mx-auto flex min-h-screen w-full max-w-4xl flex-col px-4 py-8 sm:px-6 sm:py-12">
        <section className="scene-enter rounded-2xl border border-slate-200 bg-white/80 p-6 shadow-2xl backdrop-blur-md sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-sm uppercase tracking-[0.18em] text-slate-500">Warriors & Lords</p>
              <h1 className="mt-2 text-3xl font-semibold text-slate-900 sm:text-4xl">Create Your Character</h1>
              <p className="mt-2 text-sm text-slate-600">Logged in as {sessionUser.email}</p>
            </div>
            <button
              onClick={() => void logout()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 hover:bg-slate-100"
            >
              Logout
            </button>
          </div>

          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-2">
              <span className="text-sm text-slate-600">Character Name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-amber-300"
              />
            </label>

            <label className="flex flex-col gap-2">
              <span className="text-sm text-slate-600">Faction</span>
              <select
                value={faction}
                onChange={(e) => setFaction(e.target.value as Faction)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-amber-300"
              >
                <option value="VIKINGS">Vikings (combat bonus)</option>
                <option value="HOLYMEN">Holymen (regen bonus)</option>
              </select>
            </label>
          </div>

          <div className="mt-5 grid gap-3 sm:grid-cols-3">
            {STAT_KEYS.map((key) => (
              <div key={key} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
                <p className="text-sm capitalize text-slate-600">{key}</p>
                <div className="mt-2 flex items-center justify-between">
                  <button
                    onClick={() => adjustStat(key, -1)}
                    type="button"
                    className="h-8 w-8 rounded-md border border-slate-300 text-lg text-slate-900 hover:bg-slate-100"
                  >
                    -
                  </button>
                  <span className="text-xl font-semibold text-slate-900">{stats[key]}</span>
                  <button
                    onClick={() => adjustStat(key, 1)}
                    type="button"
                    className="h-8 w-8 rounded-md border border-slate-300 text-lg text-slate-900 hover:bg-slate-100"
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>

          <p className="mt-4 text-sm text-slate-600">
            Stat total: <strong>{statTotal}</strong> (valid range: 12-24) | Remaining: {remainingPoints}
          </p>

          {error && <p className="mt-3 text-sm text-red-300">{error}</p>}

          <button
            onClick={() => void createCharacter()}
            disabled={busy}
            className="mt-6 rounded-lg bg-amber-300 px-5 py-2.5 font-semibold text-black transition hover:bg-amber-200 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? "Preparing..." : "Enter The World"}
          </button>
        </section>
      </main>
    );
  }

  const jailedSeconds = secondsUntil(state.player.jailUntil, state.now);
  const actionsBlockedByJail = jailedSeconds > 0;
  const pvp = state.player.pvp ?? {
    wins: 0,
    losses: 0,
    streak: 0,
    bestStreak: 0,
    recent: [],
  };
  const dailyObjectives = state.player.dailyObjectives;
  const dailyStreak = state.player.dailyStreak ?? {
    current: 0,
    best: 0,
    lastRewardDay: undefined,
  };
  const streakRewardClaimedToday = dailyStreak.lastRewardDay === dailyObjectives?.dayKey;
  const pvpTotal = pvp.wins + pvp.losses;
  const pvpWinRate = pvpTotal > 0 ? Math.round((pvp.wins / pvpTotal) * 100) : 0;
  const hpPct = Math.round((state.player.health / state.player.maxHealth) * 100);
  const xpPct = Math.round((state.player.xp / state.player.xpToNext) * 100);
  const profession = state.player.profession ?? "LABORER";
  const teamMembers = state.player.teamMembers ?? [];
  const recruitProspects = state.player.recruitProspects ?? [];

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 py-6 pb-28 lg:pl-60 sm:px-6 sm:py-10 sm:pb-10">
      <section className="scene-enter rounded-2xl border border-slate-200 bg-white/80 p-5 shadow-2xl backdrop-blur-md sm:p-7">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-slate-500">Warriors & Lords</p>
            <h1 className="mt-1 text-3xl font-semibold text-slate-900 sm:text-4xl">Command Center</h1>
            <p className="mt-2 text-sm text-slate-600">
              {sessionUser.email} | Level {state.player.level} {displayFactionName(state.player.faction)} |{" "}
              {factionBonusText(state.player.faction)}
            </p>
            <p className="mt-1 text-sm text-slate-500">
              Profession: {PROFESSION_LABELS[profession]}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 sm:block">
              {busy ? "Syncing world..." : "World synced"}
              <br />
              Tick: {new Date(state.now).toLocaleTimeString()}
            </div>
            <button
              onClick={() => void logout()}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 hover:bg-slate-100"
            >
              Logout
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-sm text-slate-600">
              Health {state.player.health}/{state.player.maxHealth}
            </p>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/80">
              <div className="h-full bg-red-400" style={{ width: `${hpPct}%` }} />
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-sm text-slate-600">
              XP {state.player.xp}/{state.player.xpToNext}
            </p>
            <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/80">
              <div className="h-full bg-sky-400" style={{ width: `${xpPct}%` }} />
            </div>
          </div>
        </div>
      </section>

      {error && (
        <section className="mt-4 rounded-xl border border-red-400/50 bg-red-900/40 px-4 py-3 text-red-100">
          {error}
        </section>
      )}

      <aside className="fixed left-4 top-24 z-30 hidden w-52 flex-col gap-3 lg:flex">
        <section className="rounded-2xl border border-slate-200 bg-white/90 p-3 shadow-xl backdrop-blur-md">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Player Stats</p>
          <h3 className="mt-1 text-lg font-semibold text-slate-900">{state.player.name}</h3>
          <p className="text-xs text-slate-600">
            Lv {state.player.level} {displayFactionName(state.player.faction)}
          </p>
          <p className="mt-1 text-xs text-slate-500">{PROFESSION_LABELS[profession]}</p>

          <div className="mt-3 space-y-2 text-xs">
            <div>
              <div className="flex justify-between text-slate-600">
                <span>Health</span>
                <span>{state.player.health}/{state.player.maxHealth}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-red-400" style={{ width: `${hpPct}%` }} />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-slate-600">
                <span>XP</span>
                <span>{state.player.xp}/{state.player.xpToNext}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-sky-400" style={{ width: `${xpPct}%` }} />
              </div>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1 text-center text-[11px]">
            <div className="rounded-md border border-slate-200 bg-slate-50 px-1 py-1">
              <p className="text-slate-500">Food</p>
              <p className="font-semibold text-slate-900">{state.player.resources.food}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 px-1 py-1">
              <p className="text-slate-500">Wood</p>
              <p className="font-semibold text-slate-900">{state.player.resources.wood}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 px-1 py-1">
              <p className="text-slate-500">Gold</p>
              <p className="font-semibold text-slate-900">{state.player.resources.gold}</p>
            </div>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white/90 p-3 shadow-xl backdrop-blur-md">
          <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">Navigation</p>
          <div className="space-y-1">
            {menuItems.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveView(item.id)}
                className={`w-full rounded-lg px-3 py-2 text-left text-sm font-semibold transition ${
                  activeView === item.id
                    ? "bg-sky-600 text-white"
                    : "text-slate-700 hover:bg-slate-100"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
      </aside>

      <section className="mt-4 flex gap-2 overflow-x-auto pb-1 lg:hidden">
        {menuItems.map((item) => (
          <button
            key={item.id}
            onClick={() => setActiveView(item.id)}
            className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              activeView === item.id
                ? "bg-sky-600 text-white"
                : "border border-slate-300 bg-white text-slate-700"
            }`}
          >
            {item.label}
          </button>
        ))}
      </section>

      <section className={`mt-5 grid gap-4 lg:grid-cols-2 ${activeView === "dashboard" ? "" : "hidden"}`}>
        <div className="rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5">
          <h2 className="text-lg font-semibold text-slate-900">Core Loop Actions</h2>
          {actionsBlockedByJail && (
            <p className="mt-2 rounded-lg border border-orange-300/35 bg-orange-900/30 px-3 py-2 text-xs text-orange-100">
              Most actions are locked while jailed ({jailedSeconds}s remaining). You can still rest.
            </p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              onClick={() => void runAction("TRAIN_COMBAT")}
              disabled={busy || actionsBlockedByJail}
              className="rounded-lg bg-rose-400 px-3 py-2 text-sm font-semibold text-black hover:bg-rose-300 disabled:opacity-60"
            >
              Train Combat
            </button>
            <button
              onClick={() => void runAction("TRAIN_GATHERING")}
              disabled={busy || actionsBlockedByJail}
              className="rounded-lg bg-lime-400 px-3 py-2 text-sm font-semibold text-black hover:bg-lime-300 disabled:opacity-60"
            >
              Train Gathering
            </button>
            <button
              onClick={() => void runAction("WORK_SHIFT")}
              disabled={busy || actionsBlockedByJail}
              className="rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-black hover:bg-amber-200 disabled:opacity-60"
            >
              Work Shift
            </button>
            <button
              onClick={() => void runAction("REST")}
              disabled={busy}
              className="rounded-lg bg-sky-300 px-3 py-2 text-sm font-semibold text-black hover:bg-sky-200 disabled:opacity-60"
            >
              Rest
            </button>
          </div>

          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
            <p className="text-sm text-slate-600">Worker job (passive income every minute)</p>
            <button
              onClick={() => void runAction("TOGGLE_WORKER")}
              disabled={busy || actionsBlockedByJail}
              className="mt-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 hover:bg-slate-100 disabled:opacity-60"
            >
              {state.player.workerEnabled ? "Disable Worker" : "Enable Worker"}
            </button>
          </div>

          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
            <p className="text-sm text-slate-600">Profession specialization</p>
            {(() => {
              const mastery = state.player.professionMastery ?? 1;
              const xp = state.player.professionXp ?? 0;
              const THRESHOLDS = [0, 10, 25, 50, 100];
              const nextThreshold = mastery < 5 ? THRESHOLDS[mastery] : null;
              return (
                <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                  <span>Mastery {mastery}/5</span>
                  {nextThreshold !== null && (
                    <>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                        <div
                          className="h-full rounded-full bg-amber-400"
                          style={{ width: `${Math.min(100, (xp / nextThreshold) * 100)}%` }}
                        />
                      </div>
                      <span>{xp}/{nextThreshold} shifts</span>
                    </>
                  )}
                  {mastery === 5 && <span className="text-sky-600">★ Mastered</span>}
                </div>
              );
            })()}
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(["LABORER", "FARMER", "WOODCUTTER", "MERCENARY"] as const).map((option) => (
                <button
                  key={option}
                  onClick={() => void runAction("SET_PROFESSION", { profession: option })}
                  disabled={busy || actionsBlockedByJail || profession === option}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition disabled:opacity-50 ${
                    profession === option
                      ? "bg-amber-300 text-black"
                      : "border border-slate-300 text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  {PROFESSION_LABELS[option]}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-center">
              STR {state.player.stats.strength}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-center">
              AGI {state.player.stats.agility}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-center">
              END {state.player.stats.endurance}
            </div>
          </div>

          <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-center">
              Combat Skill {state.player.skills.combat}
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-center">
              Gathering Skill {state.player.skills.gathering}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5">
          <h2 className="text-lg font-semibold text-slate-900">Combat: PvE + Async PvP</h2>
          <p className="mt-2 text-sm text-slate-600">
            PvP attacks can trigger crime punishment (fine and jail). Jail blocks most actions.
          </p>

          <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-3">
            <p className="text-xs uppercase tracking-[0.12em] text-slate-500">PvE Tier</p>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {[1, 2, 3].map((tier) => (
                <button
                  key={tier}
                  onClick={() => setSelectedTier(tier as 1 | 2 | 3)}
                  disabled={busy}
                  className={`rounded-lg px-3 py-2 text-sm font-semibold transition disabled:opacity-60 ${selectedTier === tier
                    ? "bg-violet-300 text-black"
                    : "border border-slate-300 text-slate-900 hover:bg-slate-100"}`}
                >
                  Tier {tier}
                </button>
              ))}
            </div>
            <button
              onClick={() => setCombatOpen(true)}
              disabled={busy || actionsBlockedByJail || !!state.activeCombat}
              className="mt-2 w-full rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white hover:bg-red-600 disabled:opacity-60"
            >
              {state.activeCombat
                ? `⚔ Resume Combat — ${state.activeCombat.enemyName}`
                : `⚔ Enter Combat (Tier ${selectedTier})`}
            </button>
            {state.activeCombat && !combatOpen && (
              <button
                onClick={() => setCombatOpen(true)}
                className="mt-1 w-full rounded-lg border border-red-700 px-3 py-1 text-xs text-red-400 hover:bg-red-900/20"
              >
                Continue active fight
              </button>
            )}
          </div>

          <div className="mt-4 space-y-2">
            {state.rivals.length === 0 && (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                No rivals are available right now.
              </p>
            )}
            {state.rivals.map((rival) => (
              <div
                key={rival.id}
                className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3"
              >
                <div className="flex gap-3">
                  <NpcAvatar name={rival.name} size={72} className="shrink-0 border-slate-200" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm text-slate-900">
                          {rival.name} - Lv {rival.level} {displayFactionName(rival.faction)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {getNpcAvatarSrc(rival.name) ? "Known rival portrait" : "Portrait pending"}
                        </p>
                      </div>
                      <button
                        onClick={() => void runAction("PVP_CHALLENGE", { rivalId: rival.id })}
                        disabled={busy || actionsBlockedByJail}
                        className="rounded-md border border-slate-300 px-3 py-1 text-xs text-slate-900 hover:bg-slate-100 disabled:opacity-60"
                      >
                        Challenge
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        value={offerWageById[rival.id] ?? String(Math.max(8, rival.level * 3))}
                        onChange={(e) =>
                          setOfferWageById((prev) => ({
                            ...prev,
                            [rival.id]: e.target.value,
                          }))
                        }
                        className="w-24 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                      <button
                        onClick={() =>
                          void runAction("OFFER_EMPLOYMENT", {
                            targetType: "RIVAL",
                            targetId: rival.id,
                            wagePerDay: getOfferWage(rival.id, rival.level),
                          })
                        }
                        disabled={busy || actionsBlockedByJail}
                        className="rounded-md bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                      >
                        Offer Job
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {state.pendingPvp.length > 0 ? (
            <div className="mt-4 rounded-lg border border-sky-300/50 bg-sky-900/35 px-3 py-2 text-sm text-sky-100">
              {state.pendingPvp.map((pending) => (
                <p key={pending.id}>
                  Pending PvP resolves in {secondsUntil(pending.resolveAt, state.now)}s
                </p>
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              No pending PvP challenges.
            </p>
          )}

          <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            Crime notoriety: {state.player.notoriety}
            <br />
            Jail status: {jailedSeconds > 0 ? `${jailedSeconds}s remaining` : "Free"}
          </div>
        </div>
      </section>

      <section className={`mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5 ${activeView === "team" ? "" : "hidden"}`}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Team Management</h2>
          <span className="text-xs text-slate-500">Manage contracts and assignments</span>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Team Size</p>
            <p className="text-lg font-semibold text-slate-900">{teamMembers.length}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Daily Payroll</p>
            <p className="text-lg font-semibold text-rose-300">
              {teamMembers.reduce((sum, m) => sum + m.wagePerDay, 0)}g
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Open Prospects</p>
            <p className="text-lg font-semibold text-emerald-300">{recruitProspects.length}</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-[0.12em] text-slate-500">Your Team</h3>
            {teamMembers.length === 0 ? (
              <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                No one is on your team yet. Make an offer to a rival or yielded prospect.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {teamMembers.map((member) => (
                  <div
                    key={member.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3"
                  >
                    <div className="flex gap-3">
                      <NpcAvatar name={member.name} size={72} className="shrink-0 border-slate-200" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm text-slate-900">
                              {member.name} • Lv {member.level} • {displayFactionName(member.faction)}
                            </p>
                            <p className="mt-1 text-xs text-slate-500">
                              {getNpcAvatarSrc(member.name) ? "Portrait available" : "Portrait pending"}
                            </p>
                          </div>
                          <span className="text-xs text-slate-500">{member.wagePerDay}g/day</span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                          <span className="rounded bg-white px-2 py-0.5">Combat {member.combatSkill}</span>
                          <span className="rounded bg-white px-2 py-0.5">Worker {member.workerSkill}</span>
                          <span className="rounded bg-white px-2 py-0.5">HP {member.health}/{member.maxHealth}</span>
                          <span
                            className={`rounded px-2 py-0.5 ${
                              member.status === "ACTIVE"
                                ? "bg-emerald-100 text-emerald-700"
                                : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {member.status === "ACTIVE"
                              ? "Active"
                              : `Wounded (${secondsUntil(member.woundedUntil ?? state.now, state.now)}s)`}
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <button
                            onClick={() =>
                              void runAction("ASSIGN_TEAM_MEMBER", {
                                memberId: member.id,
                                role: "PASSIVE_INCOME",
                              })
                            }
                            disabled={busy || actionsBlockedByJail}
                            className={`rounded-md px-2 py-1 text-xs font-semibold ${
                              member.role === "PASSIVE_INCOME"
                                ? "bg-emerald-600 text-white"
                                : "border border-slate-300 text-slate-900 hover:bg-slate-100"
                            }`}
                          >
                            Passive Income
                          </button>
                          <button
                            onClick={() =>
                              void runAction("ASSIGN_TEAM_MEMBER", {
                                memberId: member.id,
                                role: "MILITARY_TRAINING",
                              })
                            }
                            disabled={busy || actionsBlockedByJail}
                            className={`rounded-md px-2 py-1 text-xs font-semibold ${
                              member.role === "MILITARY_TRAINING"
                                ? "bg-sky-600 text-white"
                                : "border border-slate-300 text-slate-900 hover:bg-slate-100"
                            }`}
                          >
                            Military Training
                          </button>
                          <button
                            onClick={() => void runAction("TOGGLE_TEAM_COMBAT_READY", { memberId: member.id })}
                            disabled={busy || actionsBlockedByJail || member.status !== "ACTIVE"}
                            className={`rounded-md px-2 py-1 text-xs font-semibold ${
                              member.combatReady
                                ? "bg-indigo-600 text-white"
                                : "border border-slate-300 text-slate-900 hover:bg-slate-100"
                            } disabled:opacity-50`}
                          >
                            {member.combatReady ? "Combat Ready" : "Reserve"}
                          </button>
                          <button
                            onClick={() => void runAction("RELEASE_TEAM_MEMBER", { memberId: member.id })}
                            disabled={busy || actionsBlockedByJail}
                            className="ml-auto rounded-md border border-rose-400/60 px-2 py-1 text-xs text-rose-300 hover:bg-rose-900/30"
                          >
                            Release
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <h3 className="text-sm font-semibold uppercase tracking-[0.12em] text-slate-500">Yielded Prospects</h3>
            {recruitProspects.length === 0 ? (
              <p className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                No yielded prospects available. Intimidate enemies to make them consider employment.
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {recruitProspects.map((prospect) => (
                  <div
                    key={prospect.id}
                    className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3"
                  >
                    <div className="flex gap-3">
                      <NpcAvatar name={prospect.name} size={72} className="shrink-0 border-slate-200" />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-900">
                          {prospect.name} • Lv {prospect.level} • {displayFactionName(prospect.faction)}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {getNpcAvatarSrc(prospect.name) ? "Known prospect portrait" : "Portrait pending"}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Offer expires in {secondsUntil(prospect.availableUntil, state.now)}s
                        </p>
                        <div className="mt-2 flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            value={offerWageById[prospect.id] ?? String(Math.max(6, prospect.level * 2))}
                            onChange={(e) =>
                              setOfferWageById((prev) => ({
                                ...prev,
                                [prospect.id]: e.target.value,
                              }))
                            }
                            className="w-24 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900"
                          />
                          <button
                            onClick={() =>
                              void runAction("OFFER_EMPLOYMENT", {
                                targetType: "PROSPECT",
                                targetId: prospect.id,
                                wagePerDay: getOfferWage(prospect.id, prospect.level),
                              })
                            }
                            disabled={busy || actionsBlockedByJail}
                            className="rounded-md bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                          >
                            Offer Contract
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className={`mt-4 grid gap-4 lg:grid-cols-2 ${activeView === "inventory" ? "" : "hidden"}`}>
        <div className="rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5">
          <h2 className="text-lg font-semibold text-slate-900">Inventory & Equipment</h2>
          <p className="mt-2 text-sm text-slate-600">
            Owned items: {state.player.inventory.length} | Equipped weapon: {state.player.equipped.weaponId ?? "None"} | Equipped armor: {state.player.equipped.armorId ?? "None"}
          </p>

          <div className="mt-3 space-y-2">
            {state.player.inventory.map((itemId) => {
              const item = itemById.get(itemId);
              if (!item) {
                return (
                  <div
                    key={itemId}
                    className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <p className="text-sm text-slate-900">{itemId} (legacy item)</p>
                  </div>
                );
              }
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <p className="text-sm text-slate-900">
                    {item.name} ({item.slot}) A+{item.attack} D+{item.defense} HP+{item.health}
                  </p>
                  <button
                    onClick={() => void runAction("EQUIP_ITEM", { itemId: item.id })}
                    disabled={busy || actionsBlockedByJail}
                    className="rounded-md border border-slate-300 px-3 py-1 text-xs text-slate-900 hover:bg-slate-100 disabled:opacity-60"
                  >
                    Equip
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              onClick={() => void runAction("UNEQUIP_ITEM", { slot: "weapon" })}
              disabled={busy || actionsBlockedByJail}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 hover:bg-slate-100 disabled:opacity-60"
            >
              Unequip Weapon
            </button>
            <button
              onClick={() => void runAction("UNEQUIP_ITEM", { slot: "armor" })}
              disabled={busy || actionsBlockedByJail}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 hover:bg-slate-100 disabled:opacity-60"
            >
              Unequip Armor
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5">
          <h2 className="text-lg font-semibold text-slate-900">Shop (Level-gated)</h2>
          <div className="mt-3 space-y-2">
            {state.availableShopItems.length === 0 && (
              <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
                No shop items unlocked yet. Level up to reveal new gear.
              </p>
            )}
            {state.availableShopItems.map((item) => {
              const owned = state.player.inventory.includes(item.id);
              return (
                <div
                  key={item.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
                >
                  <p className="text-sm text-slate-900">
                    {item.name} | Lv {item.requiredLevel} | {item.costGold}g
                  </p>
                  <button
                    onClick={() => void runAction("BUY_ITEM", { itemId: item.id })}
                    disabled={busy || owned || actionsBlockedByJail}
                    className="rounded-md border border-slate-300 px-3 py-1 text-xs text-slate-900 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {owned ? "Owned" : "Buy"}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      <section className={`mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5 ${activeView === "objectives" ? "" : "hidden"}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Daily Objectives</h2>
          <span className="text-xs text-slate-500">
            {dailyObjectives ? `Cycle: ${dailyObjectives.dayKey}` : "No cycle loaded"}
          </span>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Current Streak</p>
            <p className="text-lg font-semibold text-slate-900">{dailyStreak.current} days</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Best Streak</p>
            <p className="text-lg font-semibold text-violet-300">{dailyStreak.best} days</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Today&apos;s Bonus</p>
            <p className="text-sm font-semibold text-emerald-300">
              {streakRewardClaimedToday ? "Claimed" : "Pending state sync"}
            </p>
          </div>
        </div>

        {!dailyObjectives || dailyObjectives.objectives.length === 0 ? (
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            No daily objectives available yet.
          </p>
        ) : (
          <div className="mt-3 grid gap-2">
            {dailyObjectives.objectives.map((objective) => {
              const completed = objective.progress >= objective.target;
              return (
                <div
                  key={objective.id}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{objective.title}</p>
                      <p className="text-xs text-slate-500">{objective.description}</p>
                      <p className="mt-1 text-xs text-slate-600">
                        Progress: {objective.progress}/{objective.target}
                      </p>
                      <p className="text-xs text-slate-500">
                        Reward: +{objective.reward.xp} XP, +{objective.reward.gold} gold, +{objective.reward.food} food, +{objective.reward.wood} wood
                      </p>
                    </div>
                    <button
                      onClick={() => void runAction("CLAIM_DAILY_OBJECTIVE", { objectiveId: objective.id })}
                      disabled={busy || objective.claimed || !completed}
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-xs text-slate-900 hover:bg-slate-100 disabled:opacity-50"
                    >
                      {objective.claimed ? "Claimed" : completed ? "Claim" : "In Progress"}
                    </button>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/80">
                    <div
                      className="h-full bg-emerald-300"
                      style={{ width: `${Math.min(100, Math.round((objective.progress / objective.target) * 100))}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={`mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5 ${activeView === "pvp" ? "" : "hidden"}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">PvP Profile</h2>
          <span className="text-xs text-slate-500">Retention Layer</span>
        </div>

        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Wins</p>
            <p className="text-lg font-semibold text-lime-300">{pvp.wins}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Losses</p>
            <p className="text-lg font-semibold text-rose-300">{pvp.losses}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Win Rate</p>
            <p className="text-lg font-semibold text-slate-900">{pvpWinRate}%</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Streak</p>
            <p className="text-lg font-semibold text-sky-300">{pvp.streak}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <p className="text-xs text-slate-500">Best Streak</p>
            <p className="text-lg font-semibold text-violet-300">{pvp.bestStreak}</p>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          {pvp.recent.length === 0 ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
              No PvP history yet. Challenge a rival to start your combat record.
            </p>
          ) : (
            pvp.recent.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div>
                  <p className="text-sm text-slate-900">
                    {entry.outcome === "WIN" ? "Victory" : "Defeat"} vs {entry.opponentName} (Lv {entry.opponentLevel})
                  </p>
                  <p className="text-xs text-slate-500">
                    {displayFactionName(entry.opponentFaction)} | {entry.rounds} rounds | {new Date(entry.at).toLocaleString()}
                  </p>
                </div>
                <div className="text-right text-xs text-slate-600">
                  <p>{entry.xpDelta >= 0 ? `+${entry.xpDelta}` : entry.xpDelta} XP</p>
                  <p>{entry.goldDelta >= 0 ? `+${entry.goldDelta}` : entry.goldDelta} gold</p>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className={`mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5 ${activeView === "leaderboard" ? "" : "hidden"}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Season Leaderboard</h2>
          <span className="text-xs text-slate-500">
            {leaderboardLoading ? "Refreshing..." : "Auto-refresh 15s"}
          </span>
        </div>

        <div className="mt-3 flex gap-1">
          {(["overall", "pvp", "economy"] as LeaderboardCategory[]).map((cat) => (
            <button
              key={cat}
              onClick={() => setLeaderboardCategory(cat)}
              className={`rounded-md px-3 py-1 text-xs font-semibold capitalize transition ${
                leaderboardCategory === cat
                  ? "bg-amber-400 text-black"
                  : "border border-slate-200 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {leaderboardError && (
          <p className="mt-3 rounded-lg border border-red-400/40 bg-red-900/30 px-3 py-2 text-sm text-red-100">
            {leaderboardError}
          </p>
        )}

        {leaderboard.length === 0 && !leaderboardLoading ? (
          <p className="mt-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
            No rankings yet. Keep training and fighting to claim the top spot.
          </p>
        ) : (
          <div className="mt-3 grid gap-2">
            {leaderboard.map((entry) => {
              const isCurrentPlayer = entry.playerId === state.player.id;
              return (
                <div
                  key={entry.playerId}
                  className={`flex items-center justify-between rounded-lg border px-3 py-2 ${
                    isCurrentPlayer
                      ? "border-amber-300/60 bg-amber-900/25"
                      : "border-slate-200 bg-slate-50"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="w-6 text-center text-sm font-semibold text-slate-500">#{entry.rank}</span>
                    <div>
                      <p className="text-sm text-slate-900">
                        {entry.name} {isCurrentPlayer ? "(You)" : ""}
                      </p>
                      <p className="text-xs text-slate-500">
                        {displayFactionName(entry.faction as Faction)} | Lv {entry.level}
                        {leaderboardCategory === "pvp" && ` | ${entry.pvpWins}W ${entry.pvpLosses}L`}
                        {leaderboardCategory === "economy" && ` | ${entry.gold ?? 0}g | M${entry.professionMastery}`}
                        {leaderboardCategory === "overall" && ` | XP ${entry.xp}`}
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-slate-900">{entry.score.toLocaleString()}</p>
                    <p className="text-xs text-slate-500 capitalize">{leaderboardCategory} score</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      <section className={`mt-4 rounded-2xl border border-slate-200 bg-white/80 p-4 backdrop-blur-md sm:p-5 ${activeView === "events" ? "" : "hidden"}`}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Event Log</h2>
          <button
            onClick={() => {
              void refresh();
            }}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 hover:bg-slate-100"
          >
            Refresh
          </button>
        </div>
        <div className="mt-3 max-h-64 space-y-1 overflow-auto rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          {state.player.eventLog.length === 0 ? (
            <p className="text-sm text-slate-600">
              No events yet. Try a work shift, training action, or a fight to start your story.
            </p>
          ) : (
            state.player.eventLog.map((entry, index) => (
              <p key={`${entry}-${index}`} className="text-sm text-slate-600">
                {entry}
              </p>
            ))
          )}
        </div>
      </section>

      <section className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 p-3 backdrop-blur-xl sm:hidden">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-2 gap-2">
          <button
            onClick={() => void runAction("WORK_SHIFT")}
            disabled={busy || actionsBlockedByJail}
            className="rounded-lg bg-amber-300 px-3 py-2 text-sm font-semibold text-black disabled:opacity-60"
          >
            Work Shift
          </button>
          <button
            onClick={() => setCombatOpen(true)}
            disabled={busy || actionsBlockedByJail}
            className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            ⚔ Fight T{selectedTier}
          </button>
        </div>
      </section>

      {combatOpen && (
        <CombatOverlay
          tierId={selectedTier}
          existingCombat={state.activeCombat ?? null}
          playerHp={state.player.health}
          playerMaxHp={state.player.maxHealth}
          onClose={() => setCombatOpen(false)}
          runAction={runAction}
        />
      )}
    </main>
  );
}

