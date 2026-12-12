import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isoDateTodayKyiv } from "@/lib/dates";
import {
  driverPayoutCreateSchema,
  driverPayoutSettleSchema,
} from "@/lib/validators";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function mapPayoutToTransactionCategory(
  payoutType: string
): "salary" | "per_diem" | "bonus" | "other" {
  if (payoutType === "per_diem") return "per_diem";
  if (payoutType === "bonus") return "bonus";
  if (payoutType === "salary") return "salary";
  return "other";
}

function payoutLabelUk(payoutType: string): string {
  if (payoutType === "per_diem") return "Відрядні";
  if (payoutType === "bonus") return "Премія";
  if (payoutType === "deduction") return "Утримання";
  return "Зарплата";
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const driver = await prisma.driver.findUnique({ where: { id } });
    if (!driver) {
      return NextResponse.json(
        { error: "Водія не знайдено" },
        { status: 404 }
      );
    }

    const body = (await request.json()) as unknown;
    const parsed = driverPayoutCreateSchema.safeParse(body);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return NextResponse.json(
        { error: "Перевірте коректність даних нарахування", fieldErrors },
        { status: 400 }
      );
    }

    const data = parsed.data;

    const result = await prisma.$transaction(async (tx) => {
      const payout = await tx.driverPayout.create({
        data: {
          driverId: id,
          tripId: data.tripId ?? null,
          date: data.date,
          payoutType: data.payoutType,
          amountUah: data.amountUah,
          paymentForm: data.paymentForm,
          isPaid: data.isPaid,
          comment: data.comment,
        },
      });

      let transaction = null;
      if (data.isPaid && data.payoutType !== "deduction") {
        transaction = await tx.financialTransaction.create({
          data: {
            date: data.date,
            type: "expense",
            category: mapPayoutToTransactionCategory(data.payoutType),
            amountUah: data.amountUah,
            paymentForm: data.paymentForm,
            status: "completed",
            description: `${payoutLabelUk(data.payoutType)}: ${driver.fullName}${data.comment ? ` (${data.comment})` : ""}`,
            driverId: id,
            tripId: data.tripId ?? null,
            driverPayoutId: payout.id,
          },
        });
      }

      return { payout, transaction };
    });

    return NextResponse.json(result, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося створити нарахування водію" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const driver = await prisma.driver.findUnique({ where: { id } });
    if (!driver) {
      return NextResponse.json(
        { error: "Водія не знайдено" },
        { status: 404 }
      );
    }

    const body = (await request.json()) as unknown;
    const parsed = driverPayoutSettleSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Некоректні параметри виплати" },
        { status: 400 }
      );
    }

    const settle = parsed.data;
    const paymentForm = settle.paymentForm;
    const today = isoDateTodayKyiv();
    const periodFilter =
      settle.dateFrom || settle.dateTo
        ? {
            ...(settle.dateFrom ? { gte: settle.dateFrom } : {}),
            ...(settle.dateTo ? { lte: settle.dateTo } : {}),
          }
        : null;

    const updatedCount = await prisma.$transaction(async (tx) => {
      const targets = await tx.driverPayout.findMany({
        where:
          settle.action === "mark_paid"
            ? { id: settle.payoutId, driverId: id, isPaid: false }
            : {
                driverId: id,
                isPaid: false,
                payoutType: { in: ["salary", "per_diem", "bonus", "deduction"] },
                ...(periodFilter ? { date: periodFilter } : {}),
              },
      });

      for (const item of targets) {
        await tx.driverPayout.update({
          where: { id: item.id },
          data: { isPaid: true, paymentForm },
        });

        const existingTx = await tx.financialTransaction.findUnique({
          where: { driverPayoutId: item.id },
        });
        if (!existingTx) {
          // Утримання не має власного платіжного документа: воно зменшує
          // готівку, яка пішла водієві, тому в журнал іде від’ємна витрата.
          const isDeduction = item.payoutType === "deduction";
          await tx.financialTransaction.create({
            data: {
              date: today,
              type: "expense",
              category: mapPayoutToTransactionCategory(item.payoutType),
              amountUah: isDeduction ? -item.amountUah : item.amountUah,
              paymentForm,
              status: "completed",
              description: isDeduction
                ? `Утримання ${driver.fullName} — зменшує виплату`
                : `Виплата (${payoutLabelUk(item.payoutType)}): ${driver.fullName}`,
              driverId: id,
              tripId: item.tripId,
              driverPayoutId: item.id,
            },
          });
        }
      }

      return targets.length;
    });

    return NextResponse.json({ updatedCount }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося зафіксувати виплату водію" },
      { status: 500 }
    );
  }
}
