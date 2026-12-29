import { NextResponse } from "next/server";
import {
  BodyTooLargeError,
  InvalidJsonBodyError,
  readJsonBody,
} from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { vehicleUpdateSchema } from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: {
        maintenanceRecords: {
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        },
        trips: {
          orderBy: [{ startDate: "desc" }, { createdAt: "desc" }],
          include: {
            driver: { select: { id: true, fullName: true } },
            counterparty: { select: { id: true, name: true } },
          },
        },
        _count: {
          select: {
            trips: true,
            maintenanceRecords: true,
          },
        },
      },
    });

    if (!vehicle) {
      return NextResponse.json(
        { error: "Транспортний засіб не знайдено" },
        { status: 404 }
      );
    }

    return NextResponse.json({ vehicle }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити картку транспортного засобу" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const existing = await prisma.vehicle.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json(
        { error: "Транспортний засіб не знайдено" },
        { status: 404 }
      );
    }

    const body = await readJsonBody(request);
    const parsed = vehicleUpdateSchema.safeParse(body);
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

    const data = parsed.data;
    if (data.plateNumber && data.plateNumber !== existing.plateNumber) {
      const dupPlate = await prisma.vehicle.findUnique({
        where: { plateNumber: data.plateNumber },
      });
      if (dupPlate) {
        return NextResponse.json(
          {
            error: `Транспортний засіб із номером ${data.plateNumber} вже існує в базі`,
            fieldErrors: {
              plateNumber: `Транспортний засіб із номером ${data.plateNumber} вже існує в базі`,
            },
          },
          { status: 409 }
        );
      }
    }

    if (data.vin && data.vin !== existing.vin) {
      const dupVin = await prisma.vehicle.findUnique({
        where: { vin: data.vin },
      });
      if (dupVin) {
        return NextResponse.json(
          {
            error: `Транспортний засіб із VIN-кодом ${data.vin} вже існує в базі`,
            fieldErrors: {
              vin: `Транспортний засіб із VIN-кодом ${data.vin} вже існує в базі`,
            },
          },
          { status: 409 }
        );
      }
    }

    if (
      data.currentOdometerKm !== undefined &&
      data.currentOdometerKm < existing.currentOdometerKm
    ) {
      const message = `Одометр не може зменшуватися: поточний показник ${existing.currentOdometerKm} км. Від’ємний пробіг спотворив би витрати пального та ЗП у рейсах.`;
      return NextResponse.json(
        { error: message, fieldErrors: { currentOdometerKm: message } },
        { status: 400 }
      );
    }

    const vehicle = await prisma.vehicle.update({
      where: { id },
      data,
    });

    return NextResponse.json({ vehicle }, { status: 200 });
  } catch (error) {
    if (error instanceof InvalidJsonBodyError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 });
    }
    return NextResponse.json(
      { error: "Не вдалося оновити дані транспортного засобу" },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const vehicle = await prisma.vehicle.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            trips: true,
            maintenanceRecords: true,
            financialTransactions: true,
          },
        },
      },
    });

    if (!vehicle) {
      return NextResponse.json(
        { error: "Транспортний засіб не знайдено" },
        { status: 404 }
      );
    }

    const hasHistory =
      vehicle._count.trips > 0 ||
      vehicle._count.maintenanceRecords > 0 ||
      vehicle._count.financialTransactions > 0;

    if (hasHistory) {
      const updated = await prisma.vehicle.update({
        where: { id },
        data: { isArchived: true },
      });
      return NextResponse.json(
        {
          archived: true,
          vehicle: updated,
          tripsCount: vehicle._count.trips,
          message: `Автомобіль має ${vehicle._count.trips} рейсів в історії. Замість видалення його переведено в архів`,
        },
        { status: 200 }
      );
    }

    await prisma.vehicle.delete({ where: { id } });
    return NextResponse.json({ archived: false, deleted: true }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося видалити або архівувати транспортний засіб" },
      { status: 500 }
    );
  }
}
