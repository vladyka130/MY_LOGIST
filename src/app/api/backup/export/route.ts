import { NextResponse } from "next/server";
import { encryptAes256Gcm } from "@/lib/crypto";
import { prisma, prismaRaw } from "@/lib/prisma";

export async function GET() {
  try {
    const exportedAt = new Date().toISOString();
    const dateSlug = exportedAt.slice(0, 10);

    // Водії та замовники йдуть через prismaRaw: резервна копія — це файл,
    // який власник носить на флешці, тому номер телефону й ПІБ у адресі мають
    // лишатися тими самими, що й у базі, а не розшифровуватися сюди.
    // Відновлення розуміє обидва варіанти: зашифроване лишається як є.
    const [
      appSettings,
      vehicles,
      drivers,
      counterparties,
      trips,
      maintenanceRecords,
      driverPayouts,
      financialTransactions,
    ] = await Promise.all([
      prisma.appSettings.update({
        where: { id: "singleton" },
        data: { lastBackupAt: exportedAt },
      }),
      prisma.vehicle.findMany(),
      prismaRaw.driver.findMany(),
      prismaRaw.counterparty.findMany(),
      prisma.trip.findMany(),
      prisma.maintenanceRecord.findMany(),
      prisma.driverPayout.findMany(),
      prisma.financialTransaction.findMany(),
    ]);

    const backupPayload = {
      version: "1.0",
      exportedAt,
      entities: {
        appSettings: {
          ...appSettings,
          authPasswordHash: encryptAes256Gcm(appSettings.authPasswordHash),
          authHashEncrypted: true,
        },
        vehicles,
        drivers,
        counterparties,
        trips,
        maintenanceRecords,
        driverPayouts,
        financialTransactions,
      },
    };

    const jsonString = JSON.stringify(backupPayload, null, 2);

    return new NextResponse(jsonString, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="my-logist-backup-${dateSlug}.json"`,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося сформувати резервну копію БД" },
      { status: 500 }
    );
  }
}
