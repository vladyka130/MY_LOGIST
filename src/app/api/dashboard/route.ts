import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDashboardData } from "@/lib/dashboard-service";
import { dashboardQuerySchema } from "@/lib/validators";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const parsed = dashboardQuerySchema.safeParse({
      from: searchParams.get("from") ?? undefined,
      to: searchParams.get("to") ?? undefined,
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Перевірте коректність періоду" },
        { status: 400 },
      );
    }

    const data = await getDashboardData(prisma, {
      dateFrom: parsed.data.from,
      dateTo: parsed.data.to,
    });
    return NextResponse.json(data, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити дані головної панелі" },
      { status: 500 },
    );
  }
}
