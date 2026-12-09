import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { TripDomainError, updateTrip } from "@/lib/trips-service";
import { collectZodFieldErrors, tripInputSchema } from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as unknown;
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

    const trip = await prisma.$transaction((tx) =>
      updateTrip(tx, id, parsed.data)
    );
    return NextResponse.json({ trip }, { status: 200 });
  } catch (error) {
    if (error instanceof TripDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося оновити рейс. Спробуйте ще раз." },
      { status: 500 }
    );
  }
}
