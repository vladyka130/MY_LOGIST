import { NextResponse } from "next/server";
import {
  calculateDriverBalance,
  resolveDriverStatus,
} from "@/lib/calculations";
import { prisma } from "@/lib/prisma";
import { driverCreateSchema } from "@/lib/validators";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim().toLowerCase() ?? "";
    const status = searchParams.get("status") ?? "ALL";
    const includeArchived = searchParams.get("includeArchived") === "true";

    const [drivers, vehicles] = await Promise.all([
      prisma.driver.findMany({
        where: includeArchived ? {} : { isArchived: false },
        include: {
          defaultVehicle: {
            select: { id: true, plateNumber: true, brand: true, model: true },
          },
          payouts: {
            select: { payoutType: true, amountUah: true, isPaid: true },
          },
          trips: {
            where: { status: "in_progress" },
            select: { id: true },
          },
          _count: {
            select: { trips: true, payouts: true },
          },
        },
        orderBy: [{ isArchived: "asc" }, { createdAt: "desc" }],
      }),
      prisma.vehicle.findMany({
        where: { isArchived: false },
        select: { id: true, plateNumber: true, brand: true, model: true },
        orderBy: { plateNumber: "asc" },
      }),
    ]);

    const enriched = drivers
      .map((d) => {
        const balance = calculateDriverBalance(d.payouts);
        const computedStatus = resolveDriverStatus(d.status, d.trips.length);
        return {
          id: d.id,
          fullName: d.fullName,
          phone: d.phone,
          address: d.address,
          defaultVehicleId: d.defaultVehicleId,
          defaultVehicle: d.defaultVehicle,
          salaryScheme: d.salaryScheme,
          salaryRate: d.salaryRate,
          perDiemRateUah: d.perDiemRateUah,
          status: computedStatus,
          notes: d.notes,
          isArchived: d.isArchived,
          _count: d._count,
          balanceDueUah: balance.balanceDueUah,
        };
      })
      .filter((d) => {
        if (status !== "ALL" && d.status !== status) return false;
        if (!search) return true;
        return `${d.fullName} ${d.phone} ${d.defaultVehicle?.plateNumber ?? ""}`
          .toLowerCase()
          .includes(search);
      });

    return NextResponse.json({ drivers: enriched, vehicles }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити список водіїв" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const parsed = driverCreateSchema.safeParse(body);

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return NextResponse.json(
        { error: "Перевірте коректність заповнення полів", fieldErrors },
        { status: 400 }
      );
    }

    const driver = await prisma.driver.create({
      data: parsed.data,
      include: {
        defaultVehicle: {
          select: { id: true, plateNumber: true, brand: true, model: true },
        },
        _count: { select: { trips: true, payouts: true } },
      },
    });

    return NextResponse.json(
      { driver: { ...driver, balanceDueUah: 0 } },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: "Помилка сервера при створенні водія" },
      { status: 500 }
    );
  }
}
