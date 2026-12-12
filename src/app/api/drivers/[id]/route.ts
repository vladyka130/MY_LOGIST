import { NextResponse } from "next/server";
import {
  calculateDriverBalance,
  resolveDriverStatus,
} from "@/lib/calculations";
import { prisma } from "@/lib/prisma";
import {
  collectZodFieldErrors,
  driverDetailQuerySchema,
  driverUpdateSchema,
} from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const parsedQuery = driverDetailQuerySchema.safeParse({
      dateFrom: searchParams.get("dateFrom") || undefined,
      dateTo: searchParams.get("dateTo") || undefined,
    });
    if (!parsedQuery.success) {
      return NextResponse.json(
        {
          error: "Перевірте період у картці водія",
          fieldErrors: collectZodFieldErrors(parsedQuery.error.issues),
        },
        { status: 400 }
      );
    }
    const { dateFrom, dateTo } = parsedQuery.data;

    const dateFilter =
      dateFrom || dateTo
        ? {
            ...(dateFrom ? { gte: dateFrom } : {}),
            ...(dateTo ? { lte: dateTo } : {}),
          }
        : undefined;

    const [driver, activeTripsCount] = await Promise.all([
      prisma.driver.findUnique({
        where: { id },
        include: {
          defaultVehicle: {
            select: { id: true, plateNumber: true, brand: true, model: true },
          },
          trips: {
            where: dateFilter ? { startDate: dateFilter } : undefined,
            orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
            include: {
              vehicle: { select: { id: true, plateNumber: true, brand: true } },
              counterparty: { select: { id: true, name: true } },
            },
          },
          payouts: {
            where: dateFilter ? { date: dateFilter } : undefined,
            orderBy: [{ date: "desc" }, { createdAt: "desc" }],
            include: {
              trip: { select: { id: true, tripNumber: true } },
            },
          },
        },
      }),
      prisma.trip.count({
        where: { driverId: id, status: "in_progress" },
      }),
    ]);

    if (!driver) {
      return NextResponse.json(
        { error: "Водія не знайдено" },
        { status: 404 }
      );
    }

    const balance = calculateDriverBalance(driver.payouts);
    const computedStatus = resolveDriverStatus(driver.status, activeTripsCount);

    return NextResponse.json(
      { driver: { ...driver, status: computedStatus }, balance },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити картку водія" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const existing = await prisma.driver.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Водія не знайдено" },
        { status: 404 }
      );
    }

    const body = (await request.json()) as unknown;
    const parsed = driverUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Перевірте коректність полів",
          fieldErrors: collectZodFieldErrors(parsed.error.issues),
        },
        { status: 400 }
      );
    }

    const driver = await prisma.driver.update({
      where: { id },
      data: parsed.data,
    });

    return NextResponse.json({ driver }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося оновити дані водія" },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const driver = await prisma.driver.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            trips: true,
            payouts: true,
            financialTransactions: true,
          },
        },
      },
    });

    if (!driver) {
      return NextResponse.json(
        { error: "Водія не знайдено" },
        { status: 404 }
      );
    }

    const hasHistory =
      driver._count.trips > 0 ||
      driver._count.payouts > 0 ||
      driver._count.financialTransactions > 0;

    if (hasHistory) {
      const updated = await prisma.driver.update({
        where: { id },
        data: { isArchived: true },
      });
      return NextResponse.json(
        {
          archived: true,
          driver: updated,
          tripsCount: driver._count.trips,
          message: `Водій має ${driver._count.trips} рейсів в історії. Замість видалення його переведено в архів`,
        },
        { status: 200 }
      );
    }

    await prisma.driver.delete({ where: { id } });
    return NextResponse.json({ archived: false, deleted: true }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося видалити або архівувати водія" },
      { status: 500 }
    );
  }
}
