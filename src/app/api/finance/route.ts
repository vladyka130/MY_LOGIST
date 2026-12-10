import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  createManualTransaction,
  FinanceDomainError,
  listFinance,
} from "@/lib/finance-service";
import {
  collectZodFieldErrors,
  financeListQuerySchema,
  financeTransactionCreateSchema,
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

    const parsed = financeListQuerySchema.safeParse(query);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Некоректні параметри фільтрів фінансів" },
        { status: 400 }
      );
    }

    return NextResponse.json(await listFinance(prisma, parsed.data));
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити фінансовий журнал" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const parsed = financeTransactionCreateSchema.safeParse(body);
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
      createManualTransaction(tx, parsed.data)
    );
    return NextResponse.json({ transaction }, { status: 201 });
  } catch (error) {
    if (error instanceof FinanceDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося зберегти операцію. Спробуйте ще раз." },
      { status: 500 }
    );
  }
}
