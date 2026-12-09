import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptAes256Gcm } from "@/lib/crypto";
import { prisma } from "@/lib/prisma";

const backupFileSchema = z.object({
  version: z.string(),
  exportedAt: z.string(),
  entities: z.object({
    appSettings: z.object({
      id: z.literal("singleton"),
      companyName: z.string(),
      taxRateF1Percent: z.number(),
      taxRateF2Percent: z.number(),
      taxRateF3Percent: z.number(),
      defaultPerDiemUah: z.number(),
      authPasswordHash: z.string(),
      authHashEncrypted: z.boolean().optional(),
      lastBackupAt: z.string().nullable().optional(),
    }),
    vehicles: z.array(z.record(z.unknown())),
    drivers: z.array(z.record(z.unknown())),
    counterparties: z.array(z.record(z.unknown())),
    trips: z.array(z.record(z.unknown())),
    maintenanceRecords: z.array(z.record(z.unknown())),
    driverPayouts: z.array(z.record(z.unknown())),
    financialTransactions: z.array(z.record(z.unknown())),
  }),
});

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const parsed = backupFileSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Файл резервної копії має некоректний формат" },
        { status: 400 }
      );
    }

    const { entities } = parsed.data;
    const rawSettings = entities.appSettings;
    const passwordHash = rawSettings.authHashEncrypted
      ? decryptAes256Gcm(rawSettings.authPasswordHash)
      : rawSettings.authPasswordHash;

    await prisma.$transaction(async (tx) => {
      await tx.financialTransaction.deleteMany();
      await tx.driverPayout.deleteMany();
      await tx.maintenanceRecord.deleteMany();
      await tx.trip.deleteMany();
      await tx.driver.deleteMany();
      await tx.counterparty.deleteMany();
      await tx.vehicle.deleteMany();

      await tx.appSettings.upsert({
        where: { id: "singleton" },
        update: {
          companyName: rawSettings.companyName,
          taxRateF1Percent: rawSettings.taxRateF1Percent,
          taxRateF2Percent: rawSettings.taxRateF2Percent,
          taxRateF3Percent: rawSettings.taxRateF3Percent,
          defaultPerDiemUah: rawSettings.defaultPerDiemUah,
          authPasswordHash: passwordHash,
          lastBackupAt: rawSettings.lastBackupAt ?? new Date().toISOString(),
        },
        create: {
          id: "singleton",
          companyName: rawSettings.companyName,
          taxRateF1Percent: rawSettings.taxRateF1Percent,
          taxRateF2Percent: rawSettings.taxRateF2Percent,
          taxRateF3Percent: rawSettings.taxRateF3Percent,
          defaultPerDiemUah: rawSettings.defaultPerDiemUah,
          authPasswordHash: passwordHash,
          lastBackupAt: rawSettings.lastBackupAt ?? new Date().toISOString(),
        },
      });

      for (const v of entities.vehicles) {
        await tx.vehicle.create({
          data: v as never,
        });
      }
      for (const c of entities.counterparties) {
        await tx.counterparty.create({
          data: c as never,
        });
      }
      for (const d of entities.drivers) {
        await tx.driver.create({
          data: d as never,
        });
      }
      for (const t of entities.trips) {
        await tx.trip.create({
          data: t as never,
        });
      }
      for (const m of entities.maintenanceRecords) {
        await tx.maintenanceRecord.create({
          data: m as never,
        });
      }
      for (const p of entities.driverPayouts) {
        await tx.driverPayout.create({
          data: p as never,
        });
      }
      for (const f of entities.financialTransactions) {
        await tx.financialTransaction.create({
          data: f as never,
        });
      }
    });

    return NextResponse.json(
      { ok: true, message: "Базу даних успішно відновлено з резервної копії" },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "Не вдалося відновити базу даних із резервної копії" },
      { status: 500 }
    );
  }
}
