import { prisma } from "@/lib/db";
import { Prisma } from "@prisma/client";

export type TelemetryEventName =
  | "session_start"
  | "action_used"
  | "pve_result"
  | "pvp_result"
  | "level_up"
  | "jail_applied"
  | "api_error";

interface TelemetryPayload {
  userId?: string;
  playerId?: string;
  properties?: Record<string, unknown>;
  durationMs?: number;
  success?: boolean;
}

/**
 * Writes a telemetry event to the database.
 * Failures are silently swallowed — telemetry must never break game flow.
 */
export async function track(
  event: TelemetryEventName,
  payload: TelemetryPayload = {},
): Promise<void> {
  try {
    await prisma.telemetryEvent.create({
      data: {
        event,
        userId: payload.userId ?? null,
        playerId: payload.playerId ?? null,
        properties: payload.properties !== undefined ? (payload.properties as Prisma.InputJsonValue) : Prisma.JsonNull,
        durationMs: payload.durationMs ?? null,
        success: payload.success ?? null,
      },
    });
  } catch {
    // Telemetry failures must not affect the caller
  }
}

/**
 * Wraps an async function, timing it and recording the result as a telemetry event.
 */
export async function trackAction<T>(
  event: TelemetryEventName,
  context: Omit<TelemetryPayload, "durationMs" | "success">,
  fn: () => Promise<T>,
): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    await track(event, { ...context, durationMs: Date.now() - start, success: true });
    return result;
  } catch (err) {
    await track(event, { ...context, durationMs: Date.now() - start, success: false });
    throw err;
  }
}
