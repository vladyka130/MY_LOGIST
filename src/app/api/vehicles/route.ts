import { NextResponse } from "next/server";
import {
  BodyTooLargeError,
  InvalidJsonBodyError,
  readJsonBody,
} from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { vehicleCreateSchema } from "@/lib/validators";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim().toLowerCase() ?? "";
    const status = searchParams.get("status") ?? "ALL";
    const includeArchived = searchParams.get("includeArchived") === "true";

    const vehicles = await prisma.vehicle.findMany({
      where: {
        ...(includeArchived ? {} : { isArchived: false }),
        ...(status !== "ALL" ? { status } : {}),
      },
      include: {
        _count: {
          select: {
            trips: true,
            maintenanceRecords: true,
          },
        },
      },
      orderBy: [{ isArchived: "asc" }, { createdAt: "desc" }],
    });

    const filtered = search
      ? vehicles.filter((v) =>
          `${v.plateNumber} ${v.trailerPlateNumber ?? ""} ${v.brand} ${v.model} ${v.vin}`
            .toLowerCase()
            .includes(search)
        )
      : vehicles;

    return NextResponse.json({ vehicles: filtered }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити список транспортних засобів" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const body = await readJsonBody(request);
    const parsed = vehicleCreateSchema.safeParse(body);

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return NextResponse.json(
        {
          error: "Перевірте коректність заповнення полів",
          fieldErrors,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const [existingPlate, existingVin] = await Promise.all([
      prisma.vehicle.findUnique({ where: { plateNumber: data.plateNumber } }),
      prisma.vehicle.findUnique({ where: { vin: data.vin } }),
    ]);

    if (existingPlate || existingVin) {
      const fieldErrors: Record<string, string> = {};
      if (existingPlate) {
        fieldErrors.plateNumber = `Транспортний засіб із номером ${data.plateNumber} вже існує в базі`;
      }
      if (existingVin) {
        fieldErrors.vin = `Транспортний засіб із VIN-кодом ${data.vin} вже існує в базі`;
      }
      return NextResponse.json(
        {
          error:
            fieldErrors.plateNumber ??
            fieldErrors.vin ??
            "Такий ТЗ вже існує в базі",
          fieldErrors,
        },
        { status: 409 }
      );
    }

    const vehicle = await prisma.vehicle.create({
      data,
      include: {
        _count: {
          select: { trips: true, maintenanceRecords: true },
        },
      },
    });

    return NextResponse.json({ vehicle }, { status: 201 });
  } catch (error) {
    if (error instanceof InvalidJsonBodyError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof BodyTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 });
    }
    return NextResponse.json(
      { error: "Помилка сервера при створенні транспортного засобу" },
      { status: 500 }
    );
  }
}
