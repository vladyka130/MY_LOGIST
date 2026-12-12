import { NextResponse } from "next/server";
import { z } from "zod";
import { decryptAes256Gcm } from "@/lib/crypto";
import {
  BACKUP_MAX_JSON_BODY_BYTES,
  BodyTooLargeError,
  InvalidJsonBodyError,
  readJsonBody,
} from "@/lib/http";
import { prisma } from "@/lib/prisma";

/** Формат файлу резервної копії, який цей застосунок уміє відновлювати. */
const SUPPORTED_BACKUP_VERSION = "1.0";

const idField = z.string().min(1, "Ідентифікатор запису не може бути порожнім");
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const isoDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
const text = z.string();
const optionalText = z.string().nullable().optional();
const amount = z.number().finite();
const percent = z.number().finite().min(0).max(100);

const vehicleSchema = z.object({
  id: idField,
  plateNumber: text.min(1),
  trailerPlateNumber: optionalText,
  brand: text.min(1),
  model: text.min(1),
  year: z.number().int().min(1950).max(2100),
  vin: text.min(1),
  currentOdometerKm: z.number().int().min(0),
  fuelNormPer100Km: amount.min(0),
  status: text,
  notes: optionalText,
  isArchived: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

const driverSchema = z.object({
  id: idField,
  fullName: text.min(1),
  phone: text.min(1),
  address: optionalText,
  defaultVehicleId: z.string().nullable().optional(),
  salaryScheme: text,
  salaryRate: amount,
  perDiemRateUah: amount,
  status: text,
  notes: optionalText,
  isArchived: z.boolean(),
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

const counterpartySchema = z.object({
  id: idField,
  name: text.min(1),
  edrpou: optionalText,
  contactPerson: optionalText,
  phone: optionalText,
  sourceChannel: text,
  defaultPaymentForm: text,
  paymentTermsDays: z.number().int().min(0),
  isArchived: z.boolean(),
  createdAt: isoDateTime,
});

const tripSchema = z.object({
  id: idField,
  tripNumber: text.min(1),
  clientRequestId: z.string().nullable().optional(),
  vehicleId: idField,
  driverId: idField,
  counterpartyId: idField,
  origin: text.min(1),
  destination: text.min(1),
  startDate: isoDate,
  endDate: z.string().nullable().optional(),
  tripDays: z.number().int().min(1),
  distanceLoadedKm: z.number().int().min(0),
  distanceEmptyKm: z.number().int().min(0),
  odometerStartKm: z.number().int().nullable().optional(),
  odometerEndKm: z.number().int().nullable().optional(),
  cargoDescription: text.min(1),
  cargoType: text,
  cargoQuantity: optionalText,
  weightLoadedTons: amount,
  weightUnloadedTons: amount.nullable().optional(),
  weightDiffTons: amount,
  shortageNote: optionalText,
  freightAmount: amount,
  currency: text,
  exchangeRate: amount,
  paymentForm: text,
  taxRatePercent: amount,
  status: text,
  paymentStatus: text,
  paymentDueDate: z.string().nullable().optional(),
  paidAt: z.string().nullable().optional(),
  totalExpensesUah: amount,
  netProfitUah: amount,
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
});

const maintenanceSchema = z.object({
  id: idField,
  vehicleId: idField,
  tripId: z.string().nullable().optional(),
  date: isoDate,
  serviceType: text,
  description: text.min(1),
  serviceStationName: optionalText,
  odometerKm: z.number().int().min(0),
  partsCostUah: amount,
  laborCostUah: amount,
  totalCostUah: amount,
  paymentForm: text,
  createdAt: isoDateTime,
});

const payoutSchema = z.object({
  id: idField,
  driverId: idField,
  tripId: z.string().nullable().optional(),
  date: isoDate,
  payoutType: text,
  amountUah: amount,
  paymentForm: text,
  isPaid: z.boolean(),
  comment: optionalText,
  createdAt: isoDateTime,
});

const transactionSchema = z.object({
  id: idField,
  date: isoDate,
  type: z.enum(["income", "expense"]),
  category: text.min(1),
  amountUah: amount,
  paymentForm: text,
  status: z.enum(["pending", "completed"]),
  description: text,
  tripId: z.string().nullable().optional(),
  vehicleId: z.string().nullable().optional(),
  driverId: z.string().nullable().optional(),
  counterpartyId: z.string().nullable().optional(),
  fuelLiters: amount.nullable().optional(),
  fuelPricePerLiter: amount.nullable().optional(),
  fuelStationName: optionalText,
  maintenanceRecordId: z.string().nullable().optional(),
  driverPayoutId: z.string().nullable().optional(),
  createdAt: isoDateTime,
});

const backupFileSchema = z.object({
  version: text,
  exportedAt: isoDateTime,
  entities: z.object({
    appSettings: z.object({
      id: z.literal("singleton"),
      companyName: text.min(1),
      taxRateF1Percent: percent,
      taxRateF2Percent: percent,
      taxRateF3Percent: percent,
      defaultPerDiemUah: amount.min(0),
      authPasswordHash: text.min(1),
      authHashEncrypted: z.boolean().optional(),
      lastBackupAt: z.string().nullable().optional(),
    }),
    vehicles: z.array(vehicleSchema),
    drivers: z.array(driverSchema),
    counterparties: z.array(counterpartySchema),
    trips: z.array(tripSchema),
    maintenanceRecords: z.array(maintenanceSchema),
    driverPayouts: z.array(payoutSchema),
    financialTransactions: z.array(transactionSchema),
  }),
});

type BackupEntities = z.infer<typeof backupFileSchema>["entities"];

/**
 * Усі посилання копії мають вести на записи з тієї ж копії, інакше
 * відновлення залишило б у базі «сирі» рейси, виплати та операції.
 */
function collectBrokenLinks(entities: BackupEntities): string[] {
  const vehicles = new Set(entities.vehicles.map((item) => item.id));
  const drivers = new Set(entities.drivers.map((item) => item.id));
  const counterparties = new Set(entities.counterparties.map((item) => item.id));
  const trips = new Set(entities.trips.map((item) => item.id));
  const maintenance = new Set(
    entities.maintenanceRecords.map((item) => item.id)
  );
  const payouts = new Set(entities.driverPayouts.map((item) => item.id));

  const problems: string[] = [];
  const check = (
    owner: string,
    label: string,
    value: string | null | undefined,
    known: Set<string>
  ) => {
    if (value && !known.has(value)) {
      problems.push(`${owner}: ${label} → ${value}`);
    }
  };

  for (const driver of entities.drivers) {
    check(driver.fullName, "тягач", driver.defaultVehicleId, vehicles);
  }
  for (const trip of entities.trips) {
    check(trip.tripNumber, "тягач", trip.vehicleId, vehicles);
    check(trip.tripNumber, "водій", trip.driverId, drivers);
    check(trip.tripNumber, "замовник", trip.counterpartyId, counterparties);
  }
  for (const record of entities.maintenanceRecords) {
    check(record.description, "тягач", record.vehicleId, vehicles);
    check(record.description, "рейс", record.tripId, trips);
  }
  for (const payout of entities.driverPayouts) {
    check(payout.payoutType, "водій", payout.driverId, drivers);
    check(payout.payoutType, "рейс", payout.tripId, trips);
  }
  for (const tx of entities.financialTransactions) {
    check(tx.description, "рейс", tx.tripId, trips);
    check(tx.description, "тягач", tx.vehicleId, vehicles);
    check(tx.description, "водій", tx.driverId, drivers);
    check(tx.description, "замовник", tx.counterpartyId, counterparties);
    check(tx.description, "ремонт", tx.maintenanceRecordId, maintenance);
    check(tx.description, "нарахування", tx.driverPayoutId, payouts);
  }

  return problems;
}

function collectDuplicateIds(entities: BackupEntities): string[] {
  const groups: ReadonlyArray<[string, ReadonlyArray<{ id: string }>]> = [
    ["тягачі", entities.vehicles],
    ["водії", entities.drivers],
    ["замовники", entities.counterparties],
    ["рейси", entities.trips],
    ["ременти", entities.maintenanceRecords],
    ["нарахування", entities.driverPayouts],
    ["операції", entities.financialTransactions],
  ];

  const problems: string[] = [];
  for (const [label, items] of groups) {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.id)) {
        problems.push(`${label}: ${item.id}`);
      }
      seen.add(item.id);
    }
  }
  return problems;
}

export async function POST(request: Request) {
  try {
    let body: unknown;
    try {
      body = await readJsonBody(request, BACKUP_MAX_JSON_BODY_BYTES);
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        return NextResponse.json(
          {
            error:
              "Резервна копія завелика для відновлення. Перевірте, що це файл .json із цього застосунку.",
          },
          { status: 413 }
        );
      }
      if (error instanceof InvalidJsonBodyError) {
        return NextResponse.json(
          { error: "Файл резервної копії має некоректний формат" },
          { status: 400 }
        );
      }
      throw error;
    }
    const declaredVersion =
      typeof body === "object" && body !== null
        ? (body as { version?: unknown }).version
        : undefined;
    if (
      typeof declaredVersion === "string" &&
      declaredVersion !== SUPPORTED_BACKUP_VERSION
    ) {
      return NextResponse.json(
        {
          error: `Формат резервної копії не підтримується: знайдено версію ${declaredVersion}, застосунок відновлює ${SUPPORTED_BACKUP_VERSION}`,
        },
        { status: 400 }
      );
    }

    const parsed = backupFileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Файл резервної копії має некоректний формат" },
        { status: 400 }
      );
    }

    const { entities } = parsed.data;
    const brokenLinks = collectBrokenLinks(entities);
    if (brokenLinks.length > 0) {
      return NextResponse.json(
        {
          error: `Резервна копія посилається на відсутні записи: ${brokenLinks
            .slice(0, 3)
            .join("; ")}${
            brokenLinks.length > 3 ? ` та ще ${brokenLinks.length - 3}` : ""
          }. Відновлення скасовано, база не змінена.`,
        },
        { status: 400 }
      );
    }

    const duplicates = collectDuplicateIds(entities);
    if (duplicates.length > 0) {
      return NextResponse.json(
        {
          error: `У резервній копії повторюються ідентифікатори: ${duplicates
            .slice(0, 3)
            .join("; ")}. Відновлення скасовано, база не змінена.`,
        },
        { status: 400 }
      );
    }

    const rawSettings = entities.appSettings;
    const passwordHash = rawSettings.authHashEncrypted
      ? decryptAes256Gcm(rawSettings.authPasswordHash)
      : rawSettings.authPasswordHash;
    const restoredAt = rawSettings.lastBackupAt ?? new Date().toISOString();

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
          lastBackupAt: restoredAt,
        },
        create: {
          id: "singleton",
          companyName: rawSettings.companyName,
          taxRateF1Percent: rawSettings.taxRateF1Percent,
          taxRateF2Percent: rawSettings.taxRateF2Percent,
          taxRateF3Percent: rawSettings.taxRateF3Percent,
          defaultPerDiemUah: rawSettings.defaultPerDiemUah,
          authPasswordHash: passwordHash,
          lastBackupAt: restoredAt,
        },
      });

      for (const vehicle of entities.vehicles) {
        await tx.vehicle.create({ data: vehicle });
      }
      for (const counterparty of entities.counterparties) {
        await tx.counterparty.create({ data: counterparty });
      }
      for (const driver of entities.drivers) {
        await tx.driver.create({ data: driver });
      }
      for (const trip of entities.trips) {
        await tx.trip.create({ data: trip });
      }
      for (const record of entities.maintenanceRecords) {
        await tx.maintenanceRecord.create({ data: record });
      }
      for (const payout of entities.driverPayouts) {
        await tx.driverPayout.create({ data: payout });
      }
      for (const transaction of entities.financialTransactions) {
        await tx.financialTransaction.create({ data: transaction });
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
