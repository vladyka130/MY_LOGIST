import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { addTripExpense, TripDomainError } from "@/lib/trips-service";
import {
  collectZodFieldErrors,
  tripExpenseCreateSchema,
} from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as unknown;
    const parsed = tripExpenseCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Перевірте коректність витрати",
          fieldErrors: collectZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const trip = await prisma.$transaction((tx) =>
      addTripExpense(tx, id, parsed.data)
    );
    return NextResponse.json({ trip }, { status: 201 });
  } catch (error) {
    if (error instanceof TripDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося зберегти витрату. Спробуйте ще раз." },
      { status: 500 }
    );
  }
}
