import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { EngineState, Player, PendingPvp } from "./types";
import { RIVALS } from "./constants";

export const WORLD_PENDING_PVP_KEY = "pending_pvp";

function createInitialState(): EngineState {
  return {
    players: {},
    pendingPvp: {},
    activeCombats: {},
    rivals: RIVALS,
  };
}

declare global {
  var __warriorsLordsEngineState: EngineState | undefined;
  var __warriorsLordsHydrated: boolean | undefined;
  var __warriorsLordsHydrationPromise: Promise<void> | undefined;
}

export const engineState =
  globalThis.__warriorsLordsEngineState ?? createInitialState();

if (!globalThis.__warriorsLordsEngineState) {
  globalThis.__warriorsLordsEngineState = engineState;
}

function toPendingRecord(value: unknown): Record<string, PendingPvp> {
  if (!value || typeof value !== "object") return {};

  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => {
      if (!v || typeof v !== "object") return false;
      const p = v as PendingPvp;
      return (
        typeof p.id === "string" &&
        typeof p.playerId === "string" &&
        typeof p.rivalId === "string"
      );
    })
    .map(([k, v]) => [k, v as PendingPvp]);

  return Object.fromEntries(entries);
}

export function toJsonValue<T>(value: T): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

export async function savePlayer(player: Player): Promise<void> {
  await prisma.playerState.upsert({
    where: { id: player.id },
    create: {
      id: player.id,
      ownerUserId: player.ownerUserId ?? null,
      name: player.name,
      faction: player.faction,
      state: toJsonValue(player),
    },
    update: {
      name: player.name,
      faction: player.faction,
      state: toJsonValue(player),
    },
  });
}

export async function savePendingPvp(): Promise<void> {
  await prisma.worldState.upsert({
    where: { key: WORLD_PENDING_PVP_KEY },
    create: {
      key: WORLD_PENDING_PVP_KEY,
      value: toJsonValue(engineState.pendingPvp),
    },
    update: {
      value: toJsonValue(engineState.pendingPvp),
    },
  });
}

export async function loadPlayerIntoMemory(playerId: string): Promise<Player | null> {
  const cached = engineState.players[playerId];
  if (cached) return cached;

  const row = await prisma.playerState.findUnique({ where: { id: playerId } });
  if (!row) return null;

  const player = row.state as unknown as Player;
  player.ownerUserId = row.ownerUserId ?? undefined;
  engineState.players[player.id] = player;
  return player;
}

export async function hydrateFromDatabase(): Promise<void> {
  const [players, world] = await Promise.all([
    prisma.playerState.findMany(),
    prisma.worldState.findUnique({ where: { key: WORLD_PENDING_PVP_KEY } }),
  ]);

  engineState.players = Object.fromEntries(
    players.map((row) => {
      const player = row.state as unknown as Player;
      player.ownerUserId = row.ownerUserId ?? undefined;
      return [player.id, player];
    }),
  );
  engineState.pendingPvp = toPendingRecord(world?.value);
}

export async function getPlayerByOwner(ownerUserId: string): Promise<Player | null> {
  const cached = Object.values(engineState.players).find(
    (p) => p.ownerUserId === ownerUserId,
  );
  if (cached) return cached;

  const row = await prisma.playerState.findUnique({ where: { ownerUserId } });
  if (!row) return null;

  return loadPlayerIntoMemory(row.id);
}

export async function ensureHydrated(): Promise<void> {
  if (globalThis.__warriorsLordsHydrated) return;

  if (!globalThis.__warriorsLordsHydrationPromise) {
    globalThis.__warriorsLordsHydrationPromise = hydrateFromDatabase()
      .then(() => {
        globalThis.__warriorsLordsHydrated = true;
      })
      .finally(() => {
        globalThis.__warriorsLordsHydrationPromise = undefined;
      });
  }

  await globalThis.__warriorsLordsHydrationPromise;
}
