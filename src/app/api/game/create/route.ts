import { NextResponse } from "next/server";
import { createCharacter } from "@/lib/game";
import { getAuthenticatedUser } from "@/lib/auth";
import { CreateCharacterSchema, formatZodError } from "@/lib/schemas";

export async function POST(request: Request) {
  try {
    const user = await getAuthenticatedUser(request);
    if (!user) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

    const body: unknown = await request.json();
    const parsed = CreateCharacterSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request.", details: formatZodError(parsed.error) },
        { status: 400 },
      );
    }

    const state = await createCharacter({
      ownerUserId: user.id,
      ...parsed.data,
    });

    return NextResponse.json(state, { status: 201 });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unexpected error." },
      { status: 400 },
    );
  }
}
