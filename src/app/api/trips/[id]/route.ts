import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  deleteTrip,
  getTripDetail,
  TripDomainError,
  updateTrip,
} from "@/lib/trips-service";
import { collectZodFieldErrors, tripInputSchema } from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    return NextResponse.json(await getTripDetail(prisma, id));
  } catch (error) {
    if (error instanceof TripDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося завантажити картку рейса" },
      { status: 500 }
    );
  }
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

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await prisma.$transaction((tx) => deleteTrip(tx, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof TripDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося видалити рейс. Спробуйте ще раз." },
      { status: 500 }
    );
  }
}
