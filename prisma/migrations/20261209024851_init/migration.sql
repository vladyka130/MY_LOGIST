-- CreateTable
CREATE TABLE "Vehicle" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "plateNumber" TEXT NOT NULL,
    "trailerPlateNumber" TEXT,
    "brand" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "vin" TEXT NOT NULL,
    "currentOdometerKm" INTEGER NOT NULL,
    "fuelNormPer100Km" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "notes" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Driver" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fullName" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "address" TEXT,
    "defaultVehicleId" TEXT,
    "salaryScheme" TEXT NOT NULL,
    "salaryRate" REAL NOT NULL,
    "perDiemRateUah" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'available',
    "notes" TEXT,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Driver_defaultVehicleId_fkey" FOREIGN KEY ("defaultVehicleId") REFERENCES "Vehicle" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Counterparty" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "edrpou" TEXT,
    "contactPerson" TEXT,
    "phone" TEXT,
    "sourceChannel" TEXT NOT NULL DEFAULT 'direct',
    "defaultPaymentForm" TEXT NOT NULL DEFAULT 'F2',
    "paymentTermsDays" INTEGER NOT NULL DEFAULT 0,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Trip" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tripNumber" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "driverId" TEXT NOT NULL,
    "counterpartyId" TEXT NOT NULL,
    "origin" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "startDate" TEXT NOT NULL,
    "endDate" TEXT,
    "tripDays" INTEGER NOT NULL DEFAULT 1,
    "distanceLoadedKm" INTEGER NOT NULL,
    "distanceEmptyKm" INTEGER NOT NULL DEFAULT 0,
    "odometerStartKm" INTEGER,
    "odometerEndKm" INTEGER,
    "cargoDescription" TEXT NOT NULL,
    "cargoType" TEXT NOT NULL DEFAULT 'standard',
    "cargoQuantity" TEXT,
    "weightLoadedTons" REAL NOT NULL,
    "weightUnloadedTons" REAL,
    "weightDiffTons" REAL NOT NULL DEFAULT 0,
    "shortageNote" TEXT,
    "freightAmount" REAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'UAH',
    "exchangeRate" REAL NOT NULL DEFAULT 1,
    "paymentForm" TEXT NOT NULL,
    "taxRatePercent" REAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'planned',
    "paymentStatus" TEXT NOT NULL DEFAULT 'pending',
    "paymentDueDate" TEXT,
    "paidAt" TEXT,
    "totalExpensesUah" REAL NOT NULL DEFAULT 0,
    "netProfitUah" REAL NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Trip_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Trip_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Trip_counterpartyId_fkey" FOREIGN KEY ("counterpartyId") REFERENCES "Counterparty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FinancialTransaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "date" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amountUah" REAL NOT NULL,
    "paymentForm" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'completed',
    "description" TEXT NOT NULL,
    "tripId" TEXT,
    "vehicleId" TEXT,
    "driverId" TEXT,
    "counterpartyId" TEXT,
    "fuelLiters" REAL,
    "fuelPricePerLiter" REAL,
    "fuelStationName" TEXT,
    "maintenanceRecordId" TEXT,
    "driverPayoutId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FinancialTransaction_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinancialTransaction_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinancialTransaction_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinancialTransaction_counterpartyId_fkey" FOREIGN KEY ("counterpartyId") REFERENCES "Counterparty" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinancialTransaction_maintenanceRecordId_fkey" FOREIGN KEY ("maintenanceRecordId") REFERENCES "MaintenanceRecord" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "FinancialTransaction_driverPayoutId_fkey" FOREIGN KEY ("driverPayoutId") REFERENCES "DriverPayout" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MaintenanceRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "vehicleId" TEXT NOT NULL,
    "tripId" TEXT,
    "date" TEXT NOT NULL,
    "serviceType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "serviceStationName" TEXT,
    "odometerKm" INTEGER NOT NULL,
    "partsCostUah" REAL NOT NULL DEFAULT 0,
    "laborCostUah" REAL NOT NULL DEFAULT 0,
    "totalCostUah" REAL NOT NULL,
    "paymentForm" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MaintenanceRecord_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "MaintenanceRecord_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DriverPayout" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "driverId" TEXT NOT NULL,
    "tripId" TEXT,
    "date" TEXT NOT NULL,
    "payoutType" TEXT NOT NULL,
    "amountUah" REAL NOT NULL,
    "paymentForm" TEXT NOT NULL,
    "isPaid" BOOLEAN NOT NULL DEFAULT false,
    "comment" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DriverPayout_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "Driver" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DriverPayout_tripId_fkey" FOREIGN KEY ("tripId") REFERENCES "Trip" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AppSettings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'singleton',
    "companyName" TEXT NOT NULL,
    "taxRateF1Percent" REAL NOT NULL DEFAULT 20,
    "taxRateF2Percent" REAL NOT NULL DEFAULT 5,
    "taxRateF3Percent" REAL NOT NULL DEFAULT 0,
    "defaultPerDiemUah" REAL NOT NULL DEFAULT 500,
    "authPasswordHash" TEXT NOT NULL,
    "lastBackupAt" TEXT
);

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_plateNumber_key" ON "Vehicle"("plateNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Vehicle_vin_key" ON "Vehicle"("vin");

-- CreateIndex
CREATE INDEX "Vehicle_isArchived_idx" ON "Vehicle"("isArchived");

-- CreateIndex
CREATE INDEX "Driver_isArchived_idx" ON "Driver"("isArchived");

-- CreateIndex
CREATE INDEX "Counterparty_isArchived_idx" ON "Counterparty"("isArchived");

-- CreateIndex
CREATE UNIQUE INDEX "Trip_tripNumber_key" ON "Trip"("tripNumber");

-- CreateIndex
CREATE INDEX "Trip_startDate_idx" ON "Trip"("startDate");

-- CreateIndex
CREATE INDEX "Trip_paymentStatus_idx" ON "Trip"("paymentStatus");

-- CreateIndex
CREATE INDEX "Trip_vehicleId_idx" ON "Trip"("vehicleId");

-- CreateIndex
CREATE INDEX "Trip_driverId_idx" ON "Trip"("driverId");

-- CreateIndex
CREATE INDEX "Trip_counterpartyId_idx" ON "Trip"("counterpartyId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialTransaction_maintenanceRecordId_key" ON "FinancialTransaction"("maintenanceRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialTransaction_driverPayoutId_key" ON "FinancialTransaction"("driverPayoutId");

-- CreateIndex
CREATE INDEX "FinancialTransaction_date_idx" ON "FinancialTransaction"("date");

-- CreateIndex
CREATE INDEX "FinancialTransaction_paymentForm_idx" ON "FinancialTransaction"("paymentForm");

-- CreateIndex
CREATE INDEX "FinancialTransaction_status_idx" ON "FinancialTransaction"("status");

-- CreateIndex
CREATE INDEX "FinancialTransaction_tripId_idx" ON "FinancialTransaction"("tripId");

-- CreateIndex
CREATE INDEX "FinancialTransaction_vehicleId_idx" ON "FinancialTransaction"("vehicleId");

-- CreateIndex
CREATE INDEX "MaintenanceRecord_vehicleId_idx" ON "MaintenanceRecord"("vehicleId");

-- CreateIndex
CREATE INDEX "MaintenanceRecord_tripId_idx" ON "MaintenanceRecord"("tripId");

-- CreateIndex
CREATE INDEX "DriverPayout_driverId_idx" ON "DriverPayout"("driverId");

-- CreateIndex
CREATE INDEX "DriverPayout_tripId_idx" ON "DriverPayout"("tripId");
