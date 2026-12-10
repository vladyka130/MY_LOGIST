import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  deleteManualTransaction,
  FinanceDomainError,
  updateManualTransaction,
} from "@/lib/finance-service";
import {
  collectZodFieldErrors,
  financeTransactionUpdateSchema,
} from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const body = (await request.json()) as unknown;
    const parsed = financeTransactionUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Перевірте коректність заповнення операції",
          fieldErrors: collectZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const transaction = await prisma.$transaction((tx) =>
      updateManualTransaction(tx, id, parsed.data)
    );
    return NextResponse.json({ transaction });
  } catch (error) {
    if (error instanceof FinanceDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося оновити операцію. Спробуйте ще раз." },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await prisma.$transaction((tx) => deleteManualTransaction(tx, id));
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof FinanceDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося видалити операцію. Спробуйте ще раз." },
      { status: 500 }
    );
  }
}
