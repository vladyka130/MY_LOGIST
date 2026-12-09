import { randomBytes, scryptSync } from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function hashOwnerPassword(plainPassword: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(plainPassword, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function main() {
  const defaultPassword = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";

  await prisma.appSettings.upsert({
    where: { id: "singleton" },
    update: {},
    create: {
      id: "singleton",
      companyName: "ФОП Власник Автопарку (My-LOGIST)",
      taxRateF1Percent: 20,
      taxRateF2Percent: 5,
      taxRateF3Percent: 0,
      defaultPerDiemUah: 500,
      authPasswordHash: hashOwnerPassword(defaultPassword),
      lastBackupAt: "2026-12-01T21:00:00Z",
    },
  });

  await prisma.vehicle.upsert({
    where: { id: "veh-001" },
    update: {},
    create: {
      id: "veh-001",
      plateNumber: "AA 4821 KO",
      trailerPlateNumber: "AA 9104 XT",
      brand: "DAF",
      model: "XF 105.460",
      year: 2016,
      vin: "XLRTE47MS0E948215",
      currentOdometerKm: 684520,
      fuelNormPer100Km: 33.5,
      status: "active",
      notes: "Планове ТО на 690 000 км, страховка дійсна до 15.05.2027",
      isArchived: false,
    },
  });

  await prisma.vehicle.upsert({
    where: { id: "veh-002" },
    update: {},
    create: {
      id: "veh-002",
      plateNumber: "AA 7710 KM",
      trailerPlateNumber: "AA 4420 XP",
      brand: "MAN",
      model: "TGX 18.480",
      year: 2018,
      vin: "WMA06XZZ8JP102934",
      currentOdometerKm: 512300,
      fuelNormPer100Km: 31.8,
      status: "active",
      notes: "Основний тягач на західний напрямок",
      isArchived: false,
    },
  });

  await prisma.driver.upsert({
    where: { id: "drv-001" },
    update: {},
    create: {
      id: "drv-001",
      fullName: "Коваленко Сергій Петрович",
      phone: "+380674512289",
      address: "м. Вінниця, вул. Келецька, 45",
      defaultVehicleId: "veh-001",
      salaryScheme: "percent_freight",
      salaryRate: 12,
      perDiemRateUah: 500,
      status: "available",
      notes: "Категорії C, CE, ADR",
      isArchived: false,
    },
  });

  await prisma.driver.upsert({
    where: { id: "drv-002" },
    update: {},
    create: {
      id: "drv-002",
      fullName: "Мельник Андрій Васильович",
      phone: "+380679823310",
      address: "м. Хмельницький, вул. Проскурівська, 18",
      defaultVehicleId: "veh-002",
      salaryScheme: "per_km",
      salaryRate: 8,
      perDiemRateUah: 500,
      status: "available",
      notes: "Категорії C, CE",
      isArchived: false,
    },
  });

  await prisma.counterparty.upsert({
    where: { id: "cnt-001" },
    update: {},
    create: {
      id: "cnt-001",
      name: "ТОВ «АгроЛогістик-Південь»",
      edrpou: "41289451",
      contactPerson: "Олена Марченко",
      phone: "+380503129940",
      sourceChannel: "lardi",
      defaultPaymentForm: "F2",
      paymentTermsDays: 10,
      isArchived: false,
    },
  });

  await prisma.counterparty.upsert({
    where: { id: "cnt-002" },
    update: {},
    create: {
      id: "cnt-002",
      name: "ПП «ЗахідТранс»",
      edrpou: "39812044",
      contactPerson: "Ігор Савчук",
      phone: "+380672210485",
      sourceChannel: "direct",
      defaultPaymentForm: "F1",
      paymentTermsDays: 14,
      isArchived: false,
    },
  });

  await prisma.trip.upsert({
    where: { id: "trp-1042" },
    update: {},
    create: {
      id: "trp-1042",
      tripNumber: "TR-2026-0142",
      vehicleId: "veh-001",
      driverId: "drv-001",
      counterpartyId: "cnt-001",
      origin: "м. Вінниця (Елеватор)",
      destination: "м. Одеса (Термінал Чорноморськ)",
      startDate: "2026-11-26",
      endDate: "2026-11-28",
      tripDays: 3,
      distanceLoadedKm: 435,
      distanceEmptyKm: 45,
      odometerStartKm: 684040,
      odometerEndKm: 684520,
      cargoDescription: "Пшениця фуражна (насипом)",
      cargoType: "bulk",
      cargoQuantity: "насипом (зерновоз)",
      weightLoadedTons: 22.5,
      weightUnloadedTons: 22.3,
      weightDiffTons: -0.2,
      shortageNote: "Допустима похибка вагів терміналу (0.89%)",
      freightAmount: 42000,
      currency: "UAH",
      exchangeRate: 1,
      paymentForm: "F2",
      taxRatePercent: 5,
      status: "completed",
      paymentStatus: "pending",
      paymentDueDate: "2026-12-08",
      paidAt: null,
      totalExpensesUah: 19660,
      netProfitUah: 20240,
    },
  });

  await prisma.maintenanceRecord.upsert({
    where: { id: "mnt-088" },
    update: {},
    create: {
      id: "mnt-088",
      vehicleId: "veh-001",
      tripId: "trp-1042",
      date: "2026-11-27",
      serviceType: "tires",
      description: "Ремонт бічного проколу правого колеса причепа на трасі М-05",
      serviceStationName: "Шиномонтаж «Траса 24/7» (Умань)",
      odometerKm: 684260,
      partsCostUah: 650,
      laborCostUah: 1200,
      totalCostUah: 1850,
      paymentForm: "F3",
    },
  });

  await prisma.driverPayout.upsert({
    where: { id: "pay-301" },
    update: {},
    create: {
      id: "pay-301",
      driverId: "drv-001",
      tripId: "trp-1042",
      date: "2026-11-28",
      payoutType: "salary",
      amountUah: 5040,
      paymentForm: "F3",
      isPaid: false,
      comment: "12% від фрахту 42 000 грн",
    },
  });

  await prisma.driverPayout.upsert({
    where: { id: "pay-302" },
    update: {},
    create: {
      id: "pay-302",
      driverId: "drv-001",
      tripId: "trp-1042",
      date: "2026-11-26",
      payoutType: "per_diem",
      amountUah: 1500,
      paymentForm: "F3",
      isPaid: true,
      comment: "Відрядні: 3 дні x 500 грн",
    },
  });

  await prisma.financialTransaction.upsert({
    where: { id: "fin-901" },
    update: {},
    create: {
      id: "fin-901",
      date: "2026-11-28",
      type: "income",
      category: "freight",
      amountUah: 42000,
      paymentForm: "F2",
      status: "pending",
      description: "Фрахт по рейсу TR-2026-0142 (очікує оплати до 08.12.2026)",
      tripId: "trp-1042",
      vehicleId: "veh-001",
      driverId: "drv-001",
      counterpartyId: "cnt-001",
    },
  });

  await prisma.financialTransaction.upsert({
    where: { id: "fin-902" },
    update: {},
    create: {
      id: "fin-902",
      date: "2026-11-26",
      type: "expense",
      category: "fuel",
      amountUah: 11270,
      paymentForm: "F1",
      status: "completed",
      description: "Заправка ДП 200 л по паливній картці",
      tripId: "trp-1042",
      vehicleId: "veh-001",
      driverId: "drv-001",
      fuelLiters: 200,
      fuelPricePerLiter: 56.35,
      fuelStationName: "WOG",
    },
  });

  await prisma.financialTransaction.upsert({
    where: { id: "fin-903" },
    update: {},
    create: {
      id: "fin-903",
      date: "2026-11-27",
      type: "expense",
      category: "repair",
      amountUah: 1850,
      paymentForm: "F3",
      status: "completed",
      description: "Шиномонтаж колеса причепа в дорозі (Умань)",
      tripId: "trp-1042",
      vehicleId: "veh-001",
      driverId: "drv-001",
      maintenanceRecordId: "mnt-088",
    },
  });

  await prisma.financialTransaction.upsert({
    where: { id: "fin-904" },
    update: {},
    create: {
      id: "fin-904",
      date: "2026-11-26",
      type: "expense",
      category: "per_diem",
      amountUah: 1500,
      paymentForm: "F3",
      status: "completed",
      description: "Виплата відрядних Коваленко С.П. по рейсу TR-2026-0142",
      tripId: "trp-1042",
      vehicleId: "veh-001",
      driverId: "drv-001",
      driverPayoutId: "pay-302",
    },
  });

  console.log("Seed completed: all 8 My-LOGIST tables populated idempotently.");
}

main()
  .catch((err) => {
    console.error("Seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
