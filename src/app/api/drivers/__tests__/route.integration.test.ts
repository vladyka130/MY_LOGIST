import { PrismaClient } from "@prisma/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PATCH, POST } from "@/app/api/drivers/[id]/payouts/route";
import { GET as GET_DRIVER_CARD } from "@/app/api/drivers/[id]/route";
import {
  INTEGRATION_DATABASE_URL,
  INTEGRATION_SETTINGS_MARKER,
} from "../../../../../vitest.integration.setup";

const BASE_URL = "http://localhost/api/drivers/drv-001/payouts";
const DRIVER_ID = "drv-001";

const db = new PrismaClient();

async function resetDatabase() {
  await db.financialTransaction.deleteMany();
  await db.driverPayout.deleteMany();
  await db.maintenanceRecord.deleteMany();
  await db.trip.deleteMany();
  await db.vehicle.deleteMany();
  await db.driver.deleteMany();
  await db.counterparty.deleteMany();
  await db.appSettings.deleteMany();

  await db.appSettings.create({
    data: {
      id: "singleton",
      companyName: INTEGRATION_SETTINGS_MARKER,
      taxRateF1Percent: 20,
      taxRateF2Percent: 5,
      taxRateF3Percent: 0,
      defaultPerDiemUah: 500,
      authPasswordHash: "not-a-real-hash",
    },
  });
  await db.driver.create({
    data: {
      id: DRIVER_ID,
      fullName: "Коваленко Олег",
      phone: "+380501111111",
      salaryScheme: "percent_freight",
      salaryRate: 12,
      perDiemRateUah: 500,
    },
  });
}

function getDriverCard(query: Record<string, string>) {
  const url = new URL("http://localhost/api/drivers/drv-001");
  for (const [key, value] of Object.entries(query)) {
    url.searchParams.set(key, value);
  }
  return GET_DRIVER_CARD(new Request(url), {
    params: Promise.resolve({ id: DRIVER_ID }),
  });
}

function postPayout(payload: unknown) {
  return POST(
    new Request(BASE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ id: DRIVER_ID }) }
  );
}

function patchPayouts(payload: unknown) {
  return PATCH(
    new Request(BASE_URL, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
    { params: Promise.resolve({ id: DRIVER_ID }) }
  );
}

describe("T13 (інтеграція, ізольована БД): /api/drivers/[id]/payouts — баланс та виплата ЗП", () => {
  beforeAll(async () => {
    if (process.env.DATABASE_URL !== INTEGRATION_DATABASE_URL) {
      throw new Error(
        `Відмовлено у запуску: DATABASE_URL="${process.env.DATABASE_URL}" не є ізольованою тестовою БД`
      );
    }
  });

  beforeEach(async () => {
    await resetDatabase();
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("AC04: невиплачені нарахування не дублюються у Фінансах до виплати", async () => {
    const salary = await postPayout({
      date: "2026-12-05",
      payoutType: "salary",
      amountUah: 15000,
      paymentForm: "F3",
      isPaid: false,
    });
    expect(salary.status).toBe(201);

    const perDiem = await postPayout({
      date: "2026-12-05",
      payoutType: "per_diem",
      amountUah: 3000,
      paymentForm: "F3",
      isPaid: false,
    });
    expect(perDiem.status).toBe(201);

    expect(await db.driverPayout.count()).toBe(2);
    expect(await db.financialTransaction.count()).toBe(0);
  });

  it("AC04: виплачена премія одразу створює витрату Ф3 з категорією bonus", async () => {
    const response = await postPayout({
      date: "2026-12-05",
      payoutType: "bonus",
      amountUah: 2000,
      paymentForm: "F3",
      isPaid: true,
      comment: "За економію пального",
    });

    expect(response.status).toBe(201);
    const { payout, transaction } = await response.json();
    expect(payout).toMatchObject({
      driverId: DRIVER_ID,
      payoutType: "bonus",
      amountUah: 2000,
      paymentForm: "F3",
      isPaid: true,
    });
    expect(transaction).toMatchObject({
      type: "expense",
      category: "bonus",
      amountUah: 2000,
      paymentForm: "F3",
      status: "completed",
      driverId: DRIVER_ID,
      driverPayoutId: payout.id,
    });
    expect(transaction.description).toContain("Премія");
    expect(transaction.description).toContain("Коваленко Олег");
  });

  it("AC04: settle виплачує борг 20 000 грн і фіксує salary/per_diem/bonus у Ф3", async () => {
    await postPayout({
      date: "2026-12-05",
      payoutType: "salary",
      amountUah: 15000,
      paymentForm: "F3",
      isPaid: false,
    });
    await postPayout({
      date: "2026-12-05",
      payoutType: "per_diem",
      amountUah: 3000,
      paymentForm: "F3",
      isPaid: false,
    });
    await postPayout({
      date: "2026-12-05",
      payoutType: "bonus",
      amountUah: 2000,
      paymentForm: "F3",
      isPaid: true,
    });

    const response = await patchPayouts({ action: "settle", paymentForm: "F3" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updatedCount: 2 });

    const payouts = await db.driverPayout.findMany();
    expect(payouts.every((p) => p.isPaid)).toBe(true);

    // Залишок до виплати: 15 000 + 3 000 + 2 000 = 20 000, борг — 0
    const unpaid = await db.driverPayout.findMany({
      where: { isPaid: false },
    });
    expect(unpaid).toHaveLength(0);

    const transactions = await db.financialTransaction.findMany({
      orderBy: { category: "asc" },
    });
    expect(transactions).toHaveLength(3);
    expect(transactions.map((t) => t.category).sort()).toEqual([
      "bonus",
      "per_diem",
      "salary",
    ]);
    expect(
      transactions.reduce((sum, t) => sum + t.amountUah, 0)
    ).toBe(20000);
    expect(
      transactions.every((t) => t.paymentForm === "F3" && t.status === "completed")
    ).toBe(true);

    // Повторний settle не створює дублікатів
    const again = await patchPayouts({ action: "settle", paymentForm: "F3" });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ updatedCount: 0 });
    expect(await db.financialTransaction.count()).toBe(3);
  });

  it("AC04: mark_paid виплачує лише обране нарахування", async () => {
    const salary = await postPayout({
      date: "2026-12-05",
      payoutType: "salary",
      amountUah: 15000,
      paymentForm: "F3",
      isPaid: false,
    });
    const perDiem = await postPayout({
      date: "2026-12-05",
      payoutType: "per_diem",
      amountUah: 3000,
      paymentForm: "F3",
      isPaid: false,
    });
    const salaryId = (await salary.json()).payout.id as string;
    const perDiemId = (await perDiem.json()).payout.id as string;

    const response = await patchPayouts({
      action: "mark_paid",
      payoutId: salaryId,
      paymentForm: "F3",
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updatedCount: 1 });
    expect(
      (await db.driverPayout.findUniqueOrThrow({ where: { id: salaryId } }))
        .isPaid
    ).toBe(true);
    expect(
      (await db.driverPayout.findUniqueOrThrow({ where: { id: perDiemId } }))
        .isPaid
    ).toBe(false);
    expect(await db.financialTransaction.count()).toBe(1);
  });

  it("AC04: утримання не створює витрату, а невалідна сума блокується (400)", async () => {
    const deduction = await postPayout({
      date: "2026-12-05",
      payoutType: "deduction",
      amountUah: 500,
      paymentForm: "F3",
      isPaid: true,
    });
    expect(deduction.status).toBe(201);
    expect(await db.financialTransaction.count()).toBe(0);

    const invalid = await postPayout({
      date: "2026-12-05",
      payoutType: "salary",
      amountUah: 0,
      paymentForm: "F3",
      isPaid: false,
    });
    expect(invalid.status).toBe(400);
    const body = await invalid.json();
    expect(body.error).toBe("Перевірте коректність даних нарахування");
    expect(body.fieldErrors.amountUah).toBe("Сума має бути більшою за 0");
    expect(await db.driverPayout.count()).toBe(1);
  });

  it("AC04: settle закриває лише невиплачені нарахування обраного періоду", async () => {
    await postPayout({
      date: "2026-10-05",
      payoutType: "salary",
      amountUah: 4000,
      paymentForm: "F3",
      isPaid: false,
    });
    await postPayout({
      date: "2026-10-20",
      payoutType: "per_diem",
      amountUah: 1500,
      paymentForm: "F3",
      isPaid: false,
    });
    await postPayout({
      date: "2026-12-05",
      payoutType: "bonus",
      amountUah: 2000,
      paymentForm: "F3",
      isPaid: false,
    });

    const october = await patchPayouts({
      action: "settle",
      paymentForm: "F2",
      dateFrom: "2026-10-01",
      dateTo: "2026-10-31",
    });
    expect(october.status).toBe(200);
    expect(await october.json()).toEqual({ updatedCount: 2 });

    expect(
      (
        await db.driverPayout.findMany({
          where: { date: { gte: "2026-12-01" } },
        })
      ).every((p) => !p.isPaid)
    ).toBe(true);
    expect(await db.financialTransaction.count()).toBe(2);
    expect(
      (await db.financialTransaction.aggregate({ _sum: { amountUah: true } }))
        ._sum.amountUah
    ).toBe(5500);
    expect(
      await db.driverPayout.count({
        where: { isPaid: true, paymentForm: "F2" },
      })
    ).toBe(2);

    // Решта боргу закривається лише коли період не обмежено
    const rest = await patchPayouts({ action: "settle", paymentForm: "F3" });
    expect(await rest.json()).toEqual({ updatedCount: 1 });
    expect(await db.driverPayout.count({ where: { isPaid: false } })).toBe(0);
    expect(await db.financialTransaction.count()).toBe(3);
  });

  it("AC04: settle не чіпає нарахування поза періодом навіть без дати «до»", async () => {
    await postPayout({
      date: "2026-09-10",
      payoutType: "salary",
      amountUah: 3000,
      paymentForm: "F3",
      isPaid: false,
    });
    await postPayout({
      date: "2026-11-10",
      payoutType: "salary",
      amountUah: 7000,
      paymentForm: "F3",
      isPaid: false,
    });

    const response = await patchPayouts({
      action: "settle",
      paymentForm: "F3",
      dateFrom: "2026-11-01",
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ updatedCount: 1 });

    const payouts = await db.driverPayout.findMany({
      orderBy: { date: "asc" },
    });
    expect(payouts.map((p) => p.isPaid)).toEqual([false, true]);
  });

  it("AC04: mark_paid вимагає payoutId і інакше не виплачує нічого", async () => {
    await postPayout({
      date: "2026-12-05",
      payoutType: "salary",
      amountUah: 15000,
      paymentForm: "F3",
      isPaid: false,
    });

    const response = await patchPayouts({ action: "mark_paid", paymentForm: "F3" });
    expect(response.status).toBe(400);
    expect(await db.driverPayout.count({ where: { isPaid: true } })).toBe(0);
    expect(await db.financialTransaction.count()).toBe(0);
  });

  it("AC04: settle з перевернутим періодом (від > до) повертає 400", async () => {
    const response = await patchPayouts({
      action: "settle",
      paymentForm: "F3",
      dateFrom: "2026-10-31",
      dateTo: "2026-10-01",
    });
    expect(response.status).toBe(400);
    expect(await db.driverPayout.count({ where: { isPaid: true } })).toBe(0);
  });

  it("AC04: settle застосовує утримання від'ємною витратою, тож журнал = фактична готівка", async () => {
    const salary = await postPayout({
      date: "2026-12-05",
      payoutType: "salary",
      amountUah: 15000,
      paymentForm: "F3",
      isPaid: false,
    });
    const deduction = await postPayout({
      date: "2026-12-05",
      payoutType: "deduction",
      amountUah: 800,
      paymentForm: "F3",
      isPaid: false,
    });
    const deductionId = (await deduction.json()).payout.id as string;
    expect(await salary.json()).toBeTruthy();
    expect(await db.financialTransaction.count()).toBe(0);

    const settle = await patchPayouts({ action: "settle", paymentForm: "F3" });
    expect(settle.status).toBe(200);
    // закриваються і нарахування, і утримання обраного періоду
    expect(await settle.json()).toEqual({ updatedCount: 2 });

    const rows = await db.financialTransaction.findMany({
      orderBy: { amountUah: "desc" },
    });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      type: "expense",
      category: "salary",
      amountUah: 15000,
      status: "completed",
    });
    expect(rows[1]).toMatchObject({
      type: "expense",
      category: "other",
      amountUah: -800,
      paymentForm: "F3",
      status: "completed",
      driverId: DRIVER_ID,
      driverPayoutId: deductionId,
    });
    expect(rows[1].description).toContain("Утримання");
    expect(rows[1].description).toContain("Коваленко Олег");

    // витрати за водієм = 15 000 − 800 = 14 200 — рівно готівка, що пішла
    expect(
      (await db.financialTransaction.aggregate({ _sum: { amountUah: true } }))
        ._sum.amountUah
    ).toBe(14200);
    expect(
      (await db.driverPayout.findUniqueOrThrow({ where: { id: deductionId } }))
        .isPaid
    ).toBe(true);

    const again = await patchPayouts({ action: "settle", paymentForm: "F3" });
    expect(await again.json()).toEqual({ updatedCount: 0 });
    expect(await db.financialTransaction.count()).toBe(2);
  });

  it("AC04: картка водія відхиляє некоректний період і фільтрує нарахування за датами", async () => {
    await postPayout({
      date: "2026-10-05",
      payoutType: "salary",
      amountUah: 4000,
      paymentForm: "F3",
      isPaid: false,
    });
    await postPayout({
      date: "2026-12-05",
      payoutType: "bonus",
      amountUah: 2000,
      paymentForm: "F3",
      isPaid: false,
    });

    const inverted = await getDriverCard({
      dateFrom: "2026-12-31",
      dateTo: "2026-12-01",
    });
    expect(inverted.status).toBe(400);
    const invertedBody = await inverted.json();
    expect(invertedBody.error).toBe("Перевірте період у картці водія");
    expect(invertedBody.fieldErrors.dateFrom).toBe(
      "Дата «від» не може бути пізнішою за дату «до»"
    );

    const malformed = await getDriverCard({ dateTo: "05.12.2026" });
    expect(malformed.status).toBe(400);
    expect(
      (await malformed.json()).fieldErrors.dateTo
    ).toBe("Оберіть коректну дату (РРРР-ММ-ДД)");

    const december = await getDriverCard({
      dateFrom: "2026-12-01",
      dateTo: "2026-12-31",
    });
    expect(december.status).toBe(200);
    const body = await december.json();
    expect(body.driver.payouts.map((p: { date: string }) => p.date)).toEqual([
      "2026-12-05",
    ]);
    expect(body.balance.grossUnpaidUah).toBe(2000);
  });
});
