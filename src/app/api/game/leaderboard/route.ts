import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getAuthenticatedUser } from "@/lib/auth";

type LeaderboardCategory = "overall" | "pvp" | "economy";

interface LeaderboardEntry {
  rank: number;
  playerId: string;
  name: string;
  faction: string;
  profession: string | undefined;
  level: number;
  xp: number;
  gold: number;
  wood: number;
  food: number;
  pvpWins: number;
  pvpLosses: number;
  professionMastery: number;
  score: number;
  updatedAt: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function toNumber(value: unknown, fallback = 0): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function computeScore(category: LeaderboardCategory, entry: Omit<LeaderboardEntry, "score" | "rank">): number {
  switch (category) {
    case "pvp":
      return entry.pvpWins * 10 - entry.pvpLosses * 3 + entry.level * 20;
    case "economy":
      return entry.gold * 3 + entry.wood + entry.food + entry.level * 100 + entry.professionMastery * 50;
    default:
      return entry.level * 1000 + entry.xp + entry.gold * 2 + entry.wood + entry.food;
  }
}

const VALID_CATEGORIES = new Set<string>(["overall", "pvp", "economy"]);

export async function GET(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const rawCategory = searchParams.get("category") ?? "overall";
    const category: LeaderboardCategory = VALID_CATEGORIES.has(rawCategory)
      ? (rawCategory as LeaderboardCategory)
      : "overall";

    const players = await prisma.playerState.findMany({
      select: {
        id: true,
        name: true,
        faction: true,
        state: true,
        updatedAt: true,
      },
      take: 250,
      orderBy: { updatedAt: "desc" },
    });

    const entries = players
      .map((player) => {
        if (!isRecord(player.state)) {
          return null;
        }

        const resources = isRecord(player.state.resources)
          ? player.state.resources
          : {};
        const pvp = isRecord(player.state.pvp) ? player.state.pvp : {};

        const level = Math.max(1, toNumber(player.state.level, 1));
        const xp = Math.max(0, toNumber(player.state.xp));
        const gold = Math.max(0, toNumber(resources.gold));
        const wood = Math.max(0, toNumber(resources.wood));
        const food = Math.max(0, toNumber(resources.food));
        const pvpWins = Math.max(0, toNumber(pvp.wins));
        const pvpLosses = Math.max(0, toNumber(pvp.losses));
        const professionMastery = Math.max(1, toNumber(player.state.professionMastery, 1));
        const profession = typeof player.state.profession === "string" ? player.state.profession : undefined;

        const base = {
          rank: 0,
          playerId: player.id,
          name: player.name,
          faction: player.faction,
          profession,
          level,
          xp,
          gold,
          wood,
          food,
          pvpWins,
          pvpLosses,
          professionMastery,
          updatedAt: player.updatedAt.toISOString(),
        };

        return {
          ...base,
          score: computeScore(category, base),
        } satisfies LeaderboardEntry;
      })
      .filter((entry): entry is LeaderboardEntry => entry !== null)
      .sort((a, b) => b.score - a.score || b.level - a.level || b.xp - a.xp)
      .slice(0, 10)
      .map((entry, index) => ({
        ...entry,
        rank: index + 1,
      }));

    return NextResponse.json({ entries, category, generatedAt: Date.now() });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 400 },
    );
  }
}
