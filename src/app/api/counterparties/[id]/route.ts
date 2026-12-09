import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { counterpartyUpdateSchema } from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const existing = await prisma.counterparty.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Замовника не знайдено" },
        { status: 404 }
      );
    }

    const body = (await request.json()) as unknown;
    const parsed = counterpartyUpdateSchema.safeParse(body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return NextResponse.json(
        { error: "Перевірте коректність полів", fieldErrors },
        { status: 400 }
      );
    }

    const counterparty = await prisma.counterparty.update({
      where: { id },
      data: parsed.data,
    });

    return NextResponse.json({ counterparty }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося оновити дані замовника" },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const counterparty = await prisma.counterparty.findUnique({
      where: { id },
      include: {
        _count: {
          select: { trips: true, financialTransactions: true },
        },
      },
    });

    if (!counterparty) {
      return NextResponse.json(
        { error: "Замовника не знайдено" },
        { status: 404 }
      );
    }

    const hasHistory =
      counterparty._count.trips > 0 ||
      counterparty._count.financialTransactions > 0;

    if (hasHistory) {
      const updated = await prisma.counterparty.update({
        where: { id },
        data: { isArchived: true },
      });
      return NextResponse.json(
        {
          archived: true,
          counterparty: updated,
          message: `Замовник має ${counterparty._count.trips} рейсів в історії. Замість видалення його переведено в архів`,
        },
        { status: 200 }
      );
    }

    await prisma.counterparty.delete({ where: { id } });
    return NextResponse.json({ archived: false, deleted: true }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося видалити або архівувати замовника" },
      { status: 500 }
    );
  }
}
