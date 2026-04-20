import { NextResponse } from "next/server";
import { handleAction } from "@/lib/game";
import { getAuthenticatedUser } from "@/lib/auth";
import { GameActionSchema, formatZodError } from "@/lib/schemas";
import { track } from "@/lib/services/TelemetryService";
import { z } from "zod";

export async function POST(request: Request) {
  const start = Date.now();
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body: unknown = await request.json();
    const parsed = GameActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request.", details: formatZodError(parsed.error) },
        { status: 400 },
      );
    }

    const { action, ...rest } = parsed.data;
    const payload = "payload" in rest ? (rest.payload as Record<string, unknown>) : undefined;

    const state = await handleAction({ ownerUserId: user.id, action, payload });

    await track("action_used", {
      userId: user.id,
      playerId: state.player.id,
      properties: { action, payload },
      durationMs: Date.now() - start,
      success: true,
    });

    return NextResponse.json(state);
  } catch (error) {
    await track("api_error", {
      properties: { endpoint: "/api/game/action", error: error instanceof Error ? error.message : String(error) },
      durationMs: Date.now() - start,
      success: false,
    });
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Invalid request.", details: formatZodError(error) },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 400 },
    );
  }
}
