import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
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
  if (payoutType === "salary" || payoutType === "advance") return "salary";
  return "other";
}

function payoutLabelUk(payoutType: string): string {
  if (payoutType === "per_diem") return "Відрядні";
  if (payoutType === "bonus") return "Премія";
  if (payoutType === "advance") return "Аванс";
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
    const effectiveIsPaid =
      data.payoutType === "advance" ? true : data.isPaid;

    const result = await prisma.$transaction(async (tx) => {
      const payout = await tx.driverPayout.create({
        data: {
          driverId: id,
          tripId: data.tripId ?? null,
          date: data.date,
          payoutType: data.payoutType,
          amountUah: data.amountUah,
          paymentForm: data.paymentForm,
          isPaid: effectiveIsPaid,
          comment: data.comment,
        },
      });

      let transaction = null;
      if (effectiveIsPaid && data.payoutType !== "deduction") {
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

    const { action, payoutId, paymentForm } = parsed.data;
    const today = new Date().toISOString().slice(0, 10);

    const updatedCount = await prisma.$transaction(async (tx) => {
      const targets = await tx.driverPayout.findMany({
        where:
          action === "mark_paid" && payoutId
            ? { id: payoutId, driverId: id, isPaid: false }
            : {
                driverId: id,
                isPaid: false,
                payoutType: { in: ["salary", "per_diem", "bonus"] },
              },
      });

      for (const item of targets) {
        await tx.driverPayout.update({
          where: { id: item.id },
          data: { isPaid: true, paymentForm },
        });

        if (item.payoutType !== "deduction") {
          const existingTx = await tx.financialTransaction.findUnique({
            where: { driverPayoutId: item.id },
          });
          if (!existingTx) {
            await tx.financialTransaction.create({
              data: {
                date: today,
                type: "expense",
                category: mapPayoutToTransactionCategory(item.payoutType),
                amountUah: item.amountUah,
                paymentForm,
                status: "completed",
                description: `Виплата (${payoutLabelUk(item.payoutType)}): ${driver.fullName}`,
                driverId: id,
                tripId: item.tripId,
                driverPayoutId: item.id,
              },
            });
          }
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
