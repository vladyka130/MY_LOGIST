import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { counterpartyCreateSchema } from "@/lib/validators";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim().toLowerCase() ?? "";
    const includeArchived = searchParams.get("includeArchived") === "true";

    const counterparties = await prisma.counterparty.findMany({
      where: includeArchived ? {} : { isArchived: false },
      include: {
        _count: {
          select: { trips: true, financialTransactions: true },
        },
      },
      orderBy: [{ isArchived: "asc" }, { createdAt: "desc" }],
    });

    const filtered = search
      ? counterparties.filter((c) =>
          `${c.name} ${c.edrpou ?? ""} ${c.contactPerson ?? ""} ${c.phone ?? ""}`
            .toLowerCase()
            .includes(search)
        )
      : counterparties;

    return NextResponse.json({ counterparties: filtered }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити список замовників" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const parsed = counterpartyCreateSchema.safeParse(body);

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return NextResponse.json(
        { error: "Перевірте коректність даних замовника", fieldErrors },
        { status: 400 }
      );
    }

    const counterparty = await prisma.counterparty.create({
      data: parsed.data,
      include: {
        _count: { select: { trips: true, financialTransactions: true } },
      },
    });

    return NextResponse.json({ counterparty }, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Помилка сервера при створенні замовника" },
      { status: 500 }
    );
  }
}
