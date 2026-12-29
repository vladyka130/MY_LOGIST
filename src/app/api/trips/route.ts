import { NextResponse } from "next/server";
import {
  BodyTooLargeError,
  InvalidJsonBodyError,
  readJsonBody,
} from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { createTrip, listTrips, TripDomainError } from "@/lib/trips-service";
import {
  collectZodFieldErrors,
  tripInputSchema,
  tripListQuerySchema,
} from "@/lib/validators";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const query: Record<string, string> = {};
    for (const [key, value] of params.entries()) {
      if (value.trim().length > 0) {
        query[key] = value;
      }
    }

    const parsed = tripListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Некоректні параметри фільтрів рейсів" },
        { status: 400 }
      );
    }

    return NextResponse.json(await listTrips(prisma, parsed.data));
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити реєстр рейсів" },
      { status: 500 }
    );
  }
}

function readIdempotencyKey(request: Request): string | undefined {
  const raw = request.headers.get("idempotency-key")?.trim();
  if (!raw) return undefined;
  return raw.length > 100 ? undefined : raw;
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const parsed = tripInputSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Перевірте коректність заповнення рейсу",
          fieldErrors: collectZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const clientRequestId = readIdempotencyKey(request);
    const { trip, created } = await prisma.$transaction((tx) =>
      createTrip(tx, parsed.data, clientRequestId)
    );
    return NextResponse.json({ trip }, { status: created ? 201 : 200 });
  } catch (error) {
    if (error instanceof InvalidJsonBodyError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 });
    }
    if (error instanceof TripDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося зберегти рейс. Спробуйте ще раз." },
      { status: 500 }
    );
  }
}
