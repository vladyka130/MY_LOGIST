import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { maintenanceCreateSchema } from "@/lib/validators";
import { recalculateTripFinance, TripDomainError } from "@/lib/trips-service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const vehicle = await prisma.vehicle.findUnique({ where: { id } });

    if (!vehicle) {
      return NextResponse.json(
        { error: "Транспортний засіб не знайдено" },
        { status: 404 }
      );
    }

    const body = (await request.json()) as unknown;
    const parsed = maintenanceCreateSchema.safeParse(body);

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
          error: "Перевірте коректність даних ремонту",
          fieldErrors,
        },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const totalCostUah = Number(
      (data.partsCostUah + data.laborCostUah).toFixed(2)
    );

    // Ремонт у рейсі стає його витратою, тому рейс має існувати і належати
    // саме цьому тягачу — інакше в «Фінансах» з'явиться запис про чужий рейс.
    if (data.tripId) {
      const trip = await prisma.trip.findUnique({
        where: { id: data.tripId },
        select: { id: true, vehicleId: true },
      });
      if (!trip) {
        return NextResponse.json(
          {
            error: "Рейс не знайдено",
            fieldErrors: { tripId: "Рейс не знайдено" },
          },
          { status: 404 }
        );
      }
      if (trip.vehicleId !== id) {
        return NextResponse.json(
          {
            error: "Перевірте коректність даних ремонту",
            fieldErrors: {
              tripId: "Цей рейс належить іншому тягачу",
            },
          },
          { status: 400 }
        );
      }
    }

    const result = await prisma.$transaction(async (tx) => {
      const record = await tx.maintenanceRecord.create({
        data: {
          vehicleId: id,
          tripId: data.tripId ?? null,
          date: data.date,
          serviceType: data.serviceType,
          description: data.description,
          serviceStationName: data.serviceStationName,
          odometerKm: data.odometerKm,
          partsCostUah: data.partsCostUah,
          laborCostUah: data.laborCostUah,
          totalCostUah,
          paymentForm: data.paymentForm,
        },
      });

      const transaction = await tx.financialTransaction.create({
        data: {
          date: data.date,
          type: "expense",
          category: "repair",
          amountUah: totalCostUah,
          paymentForm: data.paymentForm,
          status: "completed",
          description: `${data.description} (${vehicle.plateNumber})`,
          vehicleId: id,
          tripId: data.tripId ?? null,
          maintenanceRecordId: record.id,
        },
      });

      if (data.odometerKm > vehicle.currentOdometerKm) {
        await tx.vehicle.update({
          where: { id },
          data: { currentOdometerKm: data.odometerKm },
        });
      }

      // Ремонт у рейсі змінює його фактичні витрати — підсумки рейса
      // перераховуються за записами, а не за формою створення рейса.
      const trip = data.tripId
        ? await recalculateTripFinance(tx, data.tripId)
        : null;

      return { record, transaction, trip };
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof TripDomainError) {
      return NextResponse.json(
        { error: error.message, fieldErrors: error.fieldErrors },
        { status: error.status }
      );
    }
    return NextResponse.json(
      { error: "Не вдалося зберегти запис про ремонт або ТО" },
      { status: 500 }
    );
  }
}
