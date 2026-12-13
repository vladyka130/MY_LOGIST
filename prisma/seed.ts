/**
 * Ідемпотентний сид демонстраційної бази My-LOGIST.
 *
 * Контракт, який тут діє:
 * 1) Повне перестворення даних: спочатку deleteMany у безпечному для FK порядку,
 *    потім генерація — «старих» записів у базі не лишається.
 * 2) Жодних вручних підсумків: totalExpensesUah/netProfitUah кожного рейса
 *    обчислюються з журналу «Фінанси» та нарахувань водіям тією самою функцією,
 *    що й у застосунку (computeTripTotals), а наприкінці — перевіряються verify().
 * 3) Псевдовипадковість детермінована (фіксований PRNG): кожен прогін дає той
 *    самий набір даних, тому E2E- та інтеграційні тести лишаються стабільними.
 *    (Рядки в файлі бази відрізняються: IV у шифруванні випадковий, але після
 *    розшифрування дані ті самі.)
 * 4) Сид бере той самий клієнт, що й застосунок, тож чутливі поля (телефон,
 *    адреса, ЄДРПОУ) потрапляють у файл бази зашифрованими, а не відкрито.
 *
 * Запуск: npx prisma db seed  (або npx vite-node prisma/seed.ts)
 */
import { randomBytes, scryptSync } from "node:crypto";
import { computeTripTotals } from "../src/lib/trips-service";
import { applyLocalEnvFallback } from "../src/lib/local-env";
import { prisma } from "../src/lib/prisma";

// `vite-node` не читає .env, а Next — читає. Без ключа сид зашифрував би PII
// «нульовим» dev-ключем, і застосунок не міг би це прочитати.
applyLocalEnvFallback(["DATA_ENCRYPTION_KEY"]);

const RNG_SEED = 20261213;

function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rng = createRng(RNG_SEED);
const randInt = (min: number, max: number) => Math.floor(rng() * (max - min + 1)) + min;
const randFloat = (min: number, max: number) => min + rng() * (max - min);
const chance = (probability: number) => rng() < probability;
function pick<T>(items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)] ?? items[0];
}
const round2 = (value: number) => Number(value.toFixed(2));
const round1 = (value: number) => Number(value.toFixed(1));

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const isoToUa = (isoDate: string) =>
  `${isoDate.slice(8, 10)}.${isoDate.slice(5, 7)}.${isoDate.slice(0, 4)}`;

type PaymentForm = "F1" | "F2" | "F3";
type TaxRates = Record<PaymentForm, number>;

interface TripDraft {
  id: string;
  tripNumber: string;
  vehicleId: string;
  driverId: string;
  counterpartyId: string;
  origin: string;
  destination: string;
  startDate: string;
  endDate: string | null;
  tripDays: number;
  distanceLoadedKm: number;
  distanceEmptyKm: number;
  odometerStartKm: number | null;
  odometerEndKm: number | null;
  cargoDescription: string;
  cargoType: string;
  cargoQuantity: string | null;
  weightLoadedTons: number;
  weightUnloadedTons: number | null;
  weightDiffTons: number;
  shortageNote: string | null;
  freightAmount: number;
  currency: string;
  exchangeRate: number;
  paymentForm: PaymentForm;
  taxRatePercent: number;
  status: string;
  paymentStatus: string;
  paymentDueDate: string | null;
  paidAt: string | null;
}

interface TransactionDraft {
  id: string;
  date: string;
  type: "income" | "expense";
  category:
    | "freight"
    | "fuel"
    | "salary"
    | "per_diem"
    | "bonus"
    | "repair"
    | "parking"
    | "toll"
    | "other";
  amountUah: number;
  paymentForm: PaymentForm;
  status: "pending" | "completed";
  description: string;
  tripId?: string | null;
  vehicleId?: string | null;
  driverId?: string | null;
  counterpartyId?: string | null;
  fuelLiters?: number | null;
  fuelPricePerLiter?: number | null;
  fuelStationName?: string | null;
  maintenanceRecordId?: string | null;
  driverPayoutId?: string | null;
}

interface PayoutDraft {
  id: string;
  driverId: string;
  tripId: string | null;
  date: string;
  payoutType: "salary" | "per_diem" | "bonus" | "deduction";
  amountUah: number;
  paymentForm: PaymentForm;
  isPaid: boolean;
  comment: string;
}

interface MaintenanceDraft {
  id: string;
  vehicleId: string;
  tripId: string | null;
  date: string;
  serviceType: "planned_to" | "repair" | "parts_purchase" | "tires";
  description: string;
  serviceStationName: string;
  odometerKm: number;
  partsCostUah: number;
  laborCostUah: number;
  totalCostUah: number;
  paymentForm: PaymentForm;
  /** Рядок журналу для цього ремонту: частина генерується, частина автором. */
  transaction: TransactionDraft;
}

interface JournalOptions {
  fuelShare: number;
  extraExpenses: number;
  roadRepair: boolean;
  salary: boolean;
  perDiem: boolean;
  paidChance: number;
}

interface PendingJournal {
  trip: TripDraft;
  options: JournalOptions;
}

interface Dataset {
  trips: TripDraft[];
  transactions: TransactionDraft[];
  payouts: PayoutDraft[];
  maintenance: MaintenanceDraft[];
  journals: PendingJournal[];
}

const vehicles = [
  {
    id: "veh-001",
    plateNumber: "AA 4821 KO",
    trailerPlateNumber: "AA 9104 XT",
    brand: "DAF",
    model: "XF 105.460",
    year: 2016,
    vin: "XLRTE47MS0E948215",
    currentOdometerKm: 684520,
    fuelNormPer100Km: 33.5,
    status: "in_trip",
    notes: "Планове ТО на 690 000 км, страховка дійсна до 15.05.2027",
    isArchived: false,
  },
  {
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
  {
    id: "veh-003",
    plateNumber: "AA 3309 CB",
    trailerPlateNumber: "AA 5512 XT",
    brand: "Volvo",
    model: "FH 13.460",
    year: 2019,
    vin: "YV2RT40A3KA839201",
    currentOdometerKm: 438400,
    fuelNormPer100Km: 31.0,
    status: "in_trip",
    notes: "Рефрижераторний напрямок, у рейсі з 04.12.2026",
    isArchived: false,
  },
  {
    id: "veh-004",
    plateNumber: "AA 8820 HT",
    trailerPlateNumber: "AA 7102 XP",
    brand: "Scania",
    model: "R450",
    year: 2017,
    vin: "YS2R4X20005471829",
    currentOdometerKm: 615400,
    fuelNormPer100Km: 32.4,
    status: "maintenance",
    notes: "На СТО: планове ТО-2 після заміни гальмівних колодок",
    isArchived: false,
  },
];

interface DriverDraft {
  id: string;
  fullName: string;
  phone: string;
  address: string;
  defaultVehicleId: string;
  salaryScheme: string;
  salaryRate: number;
  perDiemRateUah: number;
  status: string;
  notes: string;
  isArchived: boolean;
}

const drivers: DriverDraft[] = [
  {
    id: "drv-001",
    fullName: "Коваленко Сергій Петрович",
    phone: "+380674512289",
    address: "м. Вінниця, вул. Келецька, 45",
    defaultVehicleId: "veh-001",
    salaryScheme: "percent_freight",
    salaryRate: 12,
    perDiemRateUah: 500,
    status: "in_trip",
    notes: "Категорії C, CE, ADR",
    isArchived: false,
  },
  {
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
  {
    id: "drv-003",
    fullName: "Бондаренко Ігор Миколайович",
    phone: "+380507341922",
    address: "м. Дніпро, просп. Слобожанський, 92",
    defaultVehicleId: "veh-003",
    salaryScheme: "percent_freight",
    salaryRate: 13,
    perDiemRateUah: 550,
    status: "in_trip",
    notes: "Досвід 9 років, міжнародні перевезення",
    isArchived: false,
  },
  {
    id: "drv-004",
    fullName: "Ткаченко Олег Вікторович",
    phone: "+380976128840",
    address: "м. Полтава, вул. Соборності, 64",
    defaultVehicleId: "veh-004",
    salaryScheme: "fixed_trip",
    salaryRate: 4500,
    perDiemRateUah: 500,
    status: "available",
    notes: "Зерновози та тенти",
    isArchived: false,
  },
];

const driverShortNames: Record<string, string> = {
  "drv-001": "Коваленко С.П.",
  "drv-002": "Мельник А.В.",
  "drv-003": "Бондаренко І.М.",
  "drv-004": "Ткаченко О.В.",
};

const counterparties = [
  {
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
  {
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
  {
    id: "cnt-003",
    name: "ТОВ «Дніпро-Агро»",
    edrpou: "40519382",
    contactPerson: "Марина Лисенко",
    phone: "+380664018873",
    sourceChannel: "della",
    defaultPaymentForm: "F1",
    paymentTermsDays: 7,
    isArchived: false,
  },
  {
    id: "cnt-004",
    name: "ФОП Савченко",
    edrpou: "3129485710",
    contactPerson: "Віталій Савченко",
    phone: "+380985531204",
    sourceChannel: "forwarder",
    defaultPaymentForm: "F3",
    paymentTermsDays: 0,
    isArchived: false,
  },
];

/** Цей рейс — фікстура E2E (t02-db-seed, db-schema): склад журналу не змінюємо. */
const lockedTrips = new Set(["trp-1042"]);

interface RouteSpec {
  origin: string;
  destination: string;
  distanceLoadedKm: number;
  cargoDescription: string;
  cargoType: string;
  cargoQuantity: string;
}

const routes: RouteSpec[] = [
  {
    origin: "м. Вінниця (Елеватор)",
    destination: "м. Чорноморськ (термінал)",
    distanceLoadedKm: 465,
    cargoDescription: "Пшениця фуражна (насипом)",
    cargoType: "bulk",
    cargoQuantity: "насипом (зерновоз)",
  },
  {
    origin: "м. Хмельницький",
    destination: "м. Гданськ (PL)",
    distanceLoadedKm: 725,
    cargoDescription: "Мебля у палетах",
    cargoType: "palletized",
    cargoQuantity: "31 палета",
  },
  {
    origin: "м. Дніпро",
    destination: "м. Львів (реф-склад)",
    distanceLoadedKm: 930,
    cargoDescription: "Охолоджена продукція",
    cargoType: "refrigerated",
    cargoQuantity: "33 палети",
  },
  {
    origin: "м. Черкаси",
    destination: "м. Миколаїв",
    distanceLoadedKm: 320,
    cargoDescription: "Металопрокат",
    cargoType: "standard",
    cargoQuantity: "16 зв’язок",
  },
  {
    origin: "м. Луцьк",
    destination: "м. Конотоп (Суми)",
    distanceLoadedKm: 540,
    cargoDescription: "Кормові добавки (ADR 6.1)",
    cargoType: "adr",
    cargoQuantity: "20 бідонів",
  },
  {
    origin: "м. Запоріжжя",
    destination: "м. Ізмаїл",
    distanceLoadedKm: 640,
    cargoDescription: "Рис-зерно",
    cargoType: "bulk",
    cargoQuantity: "насипом (зерновоз)",
  },
  {
    origin: "м. Кременчук",
    destination: "м. Ужгород",
    distanceLoadedKm: 845,
    cargoDescription: "Соняшникова олія (ISO-танк)",
    cargoType: "standard",
    cargoQuantity: "1 ISO-танк 20 т",
  },
  {
    origin: "м. Одеса (термінал)",
    destination: "м. Варшава (PL)",
    distanceLoadedKm: 950,
    cargoDescription: "Тара та пакування",
    cargoType: "palletized",
    cargoQuantity: "26 палет",
  },
];

const fuelStations = ["WOG", "OKKO", "BVS", "ANK", "Shell"];

const serviceStations = [
  "СТО «Південь-Трак»",
  "Шиномонтаж «Траса 24/7» (Умань)",
  "«Карпати-Трак» (Львів)",
  "СТО «Дорожник» (Кропивницький)",
];

const repairDescriptions = [
  "Заміна гальмівних колодок на трасі",
  "Ремонт бічного проколу колеса причепа",
  "Заміна ремкомплекту зчірного пристрою",
  "Діагностика та заміна датчика ABS",
];

const shortageNotes = [
  "Природна убыль та похибка вагів терміналу",
  "Нестача на вагах отримувача",
  "Часткове розвантаження за фактичною вагою",
];

const extraExpenseTemplates: {
  category: "parking" | "toll" | "other";
  description: string;
  min: number;
  max: number;
}[] = [
  { category: "toll", description: "Проїзд платною ділянкою М-05 (e-Plate)", min: 350, max: 900 },
  { category: "toll", description: "Vignette PL — проїзд autostrada A4", min: 900, max: 1600 },
  { category: "parking", description: "Ночівля на охоронюваному майданчику", min: 250, max: 700 },
  { category: "parking", description: "Стоянка під навантаженням, 2 доби", min: 200, max: 550 },
  { category: "other", description: "Мийка тягача після розвантаження", min: 400, max: 800 },
  { category: "other", description: "AD Blue 20 л", min: 700, max: 1200 },
  { category: "other", description: "Заміна оливи та фільтра в дорозі", min: 900, max: 1800 },
];

let txCounter = 911;
let payoutCounter = 306;
let maintenanceCounter = 90;
function nextTxId(): string {
  txCounter += 1;
  return `fin-${txCounter}`;
}
function nextPayoutId(): string {
  payoutCounter += 1;
  return `pay-${payoutCounter}`;
}
function nextMaintenanceId(): string {
  maintenanceCounter += 1;
  return `mnt-${String(maintenanceCounter).padStart(3, "0")}`;
}

function findVehicle(vehicleId: string) {
  const vehicle = vehicles.find((v) => v.id === vehicleId);
  if (!vehicle) throw new Error(`Не знайдено ТЗ ${vehicleId}`);
  return vehicle;
}
function findDriver(driverId: string) {
  const driver = drivers.find((d) => d.id === driverId);
  if (!driver) throw new Error(`Не знайдено водія ${driverId}`);
  return driver;
}
function findCounterparty(counterpartyId: string) {
  const counterparty = counterparties.find((c) => c.id === counterpartyId);
  if (!counterparty) throw new Error(`Не знайдено замовника ${counterpartyId}`);
  return counterparty;
}

function driverSalaryUah(trip: TripDraft): number {
  const driver = findDriver(trip.driverId);
  const totalKm = trip.distanceLoadedKm + trip.distanceEmptyKm;
  if (driver.salaryScheme === "percent_freight") {
    return round2((trip.freightAmount * driver.salaryRate) / 100);
  }
  if (driver.salaryScheme === "per_km") {
    return round2(totalKm * driver.salaryRate);
  }
  return round2(driver.salaryRate);
}

function salaryComment(trip: TripDraft): string {
  const driver = findDriver(trip.driverId);
  const totalKm = trip.distanceLoadedKm + trip.distanceEmptyKm;
  if (driver.salaryScheme === "percent_freight") {
    return `${driver.salaryRate}% від фрахту ${trip.freightAmount} грн`;
  }
  if (driver.salaryScheme === "per_km") {
    return `${totalKm} км x ${driver.salaryRate} грн/км`;
  }
  return "Фіксована ставка за рейс";
}

function freightIncomeTransaction(trip: TripDraft): TransactionDraft {
  const dueDate = trip.paymentDueDate ?? trip.startDate;
  return {
    id: nextTxId(),
    date: trip.paidAt ?? trip.endDate ?? trip.startDate,
    type: "income",
    category: "freight",
    amountUah: round2(trip.freightAmount * trip.exchangeRate),
    paymentForm: trip.paymentForm,
    status: trip.paidAt ? "completed" : "pending",
    description: trip.paidAt
      ? `Оплата фрахту по рейсу ${trip.tripNumber}`
      : `Фрахт по рейсу ${trip.tripNumber} (очікує оплати до ${isoToUa(dueDate)})`,
    tripId: trip.id,
    vehicleId: trip.vehicleId,
    driverId: trip.driverId,
    counterpartyId: trip.counterpartyId,
  };
}

function roadRepair(trip: TripDraft, data: Dataset) {
  const vehicle = findVehicle(trip.vehicleId);
  const parts = round2(randInt(2600, 9400));
  const labor = round2(randInt(900, 3200));
  const date = trip.endDate ?? trip.startDate;
  const description = pick(repairDescriptions);
  const id = nextMaintenanceId();
  const odometerKm = trip.odometerEndKm ?? trip.odometerStartKm ?? vehicle.currentOdometerKm;
  const tripLabel = trip.odometerStartKm !== null ? `пробіг ${odometerKm} км` : "";
  data.maintenance.push({
    id,
    vehicleId: trip.vehicleId,
    tripId: trip.id,
    date,
    serviceType: pick(["repair", "tires", "repair"] as const),
    description,
    serviceStationName: pick(serviceStations),
    odometerKm,
    partsCostUah: parts,
    laborCostUah: labor,
    totalCostUah: round2(parts + labor),
    paymentForm: "F3",
    transaction: {
      id: nextTxId(),
      date,
      type: "expense",
      category: "repair",
      amountUah: round2(parts + labor),
      paymentForm: "F3",
      status: "completed",
      description: [description, `${tripLabel}`.trim(), `рейс ${trip.tripNumber}`]
        .filter((part) => part.length > 0)
        .join(", "),
      tripId: trip.id,
      vehicleId: trip.vehicleId,
      driverId: trip.driverId,
      maintenanceRecordId: id,
    },
  });
}

/** Усі витрати й нарахування рейса: пальне, дрібні витрати, ремонт у дорозі, ЗП і відрядні. */
function generateTripJournal(trip: TripDraft, options: JournalOptions, data: Dataset) {
  const vehicle = findVehicle(trip.vehicleId);
  const driver = findDriver(trip.driverId);
  const totalKm = trip.distanceLoadedKm + trip.distanceEmptyKm;
  const litersTotal = round1((totalKm * vehicle.fuelNormPer100Km * options.fuelShare) / 100);
  const fillings = totalKm > 700 ? 2 : 1;
  const firstShare = fillings === 2 ? 0.58 : 1;
  const tripEnd = trip.endDate ?? trip.startDate;

  for (let index = 0; index < fillings; index += 1) {
    const liters = round1(index === 0 ? litersTotal * firstShare : litersTotal * (1 - firstShare));
    const pricePerLiter = round2(randFloat(54.2, 58.6));
    data.transactions.push({
      id: nextTxId(),
      date: index === 0 ? trip.startDate : addDays(trip.startDate, 1),
      type: "expense",
      category: "fuel",
      amountUah: round2(liters * pricePerLiter),
      paymentForm: chance(0.6) ? "F1" : "F3",
      status: "completed",
      description: `Заправка ДП ${liters} л — ${trip.tripNumber}`,
      tripId: trip.id,
      vehicleId: trip.vehicleId,
      driverId: trip.driverId,
      fuelLiters: liters,
      fuelPricePerLiter: pricePerLiter,
      fuelStationName: pick(fuelStations),
    });
  }

  for (let index = 0; index < options.extraExpenses; index += 1) {
    const template = pick(extraExpenseTemplates);
    data.transactions.push({
      id: nextTxId(),
      date: chance(0.5) ? trip.startDate : tripEnd,
      type: "expense",
      category: template.category,
      amountUah: round2(randInt(template.min, template.max)),
      paymentForm: "F3",
      status: "completed",
      description: `${template.description} (${trip.tripNumber})`,
      tripId: trip.id,
      vehicleId: trip.vehicleId,
      driverId: trip.driverId,
    });
  }

  if (options.roadRepair) roadRepair(trip, data);

  if (options.salary) {
    const amount = driverSalaryUah(trip);
    data.payouts.push({
      id: nextPayoutId(),
      driverId: trip.driverId,
      tripId: trip.id,
      date: tripEnd,
      payoutType: "salary",
      amountUah: amount,
      paymentForm: "F3",
      isPaid: trip.status === "completed" && chance(options.paidChance),
      comment: salaryComment(trip),
    });
  }
  if (options.perDiem) {
    const amount = round2(driver.perDiemRateUah * trip.tripDays);
    data.payouts.push({
      id: nextPayoutId(),
      driverId: trip.driverId,
      tripId: trip.id,
      date: tripEnd,
      payoutType: "per_diem",
      amountUah: amount,
      paymentForm: "F3",
      isPaid: trip.status === "completed" && chance(options.paidChance),
      comment: `Відрядні: ${trip.tripDays} дн x ${driver.perDiemRateUah} грн`,
    });
  }
}

interface TripPlan {
  tripNumber: string;
  vehicleId: string;
  counterpartyId: string;
  startDate: string;
  route: RouteSpec;
  freightRatePerKm: number;
  paymentForm: PaymentForm;
  paid: boolean;
  lossMaking: boolean;
}

const tripPlans: TripPlan[] = [
  {
    tripNumber: "TR-2026-0132",
    vehicleId: "veh-002",
    counterpartyId: "cnt-002",
    startDate: "2026-09-08",
    route: routes[0],
    freightRatePerKm: 62,
    paymentForm: "F2",
    paid: true,
    lossMaking: false,
  },
  {
    tripNumber: "TR-2026-0133",
    vehicleId: "veh-003",
    counterpartyId: "cnt-003",
    startDate: "2026-09-13",
    route: routes[2],
    freightRatePerKm: 74,
    paymentForm: "F1",
    paid: true,
    lossMaking: false,
  },
  {
    tripNumber: "TR-2026-0134",
    vehicleId: "veh-001",
    counterpartyId: "cnt-001",
    startDate: "2026-09-21",
    route: routes[5],
    freightRatePerKm: 58,
    paymentForm: "F2",
    paid: true,
    lossMaking: false,
  },
  {
    tripNumber: "TR-2026-0135",
    vehicleId: "veh-004",
    counterpartyId: "cnt-004",
    startDate: "2026-09-29",
    route: routes[6],
    freightRatePerKm: 55,
    paymentForm: "F3",
    paid: true,
    lossMaking: false,
  },
  {
    tripNumber: "TR-2026-0136",
    vehicleId: "veh-002",
    counterpartyId: "cnt-001",
    startDate: "2026-10-07",
    route: routes[1],
    freightRatePerKm: 71,
    paymentForm: "F2",
    paid: true,
    lossMaking: false,
  },
  {
    tripNumber: "TR-2026-0137",
    vehicleId: "veh-003",
    counterpartyId: "cnt-003",
    startDate: "2026-10-16",
    route: routes[7],
    freightRatePerKm: 68,
    paymentForm: "F1",
    paid: false,
    lossMaking: false,
  },
  {
    tripNumber: "TR-2026-0138",
    vehicleId: "veh-001",
    counterpartyId: "cnt-002",
    startDate: "2026-10-26",
    route: routes[3],
    freightRatePerKm: 34,
    paymentForm: "F2",
    paid: true,
    lossMaking: true,
  },
  {
    tripNumber: "TR-2026-0139",
    vehicleId: "veh-004",
    counterpartyId: "cnt-004",
    startDate: "2026-11-04",
    route: routes[4],
    freightRatePerKm: 60,
    paymentForm: "F3",
    paid: true,
    lossMaking: false,
  },
  {
    tripNumber: "TR-2026-0140",
    vehicleId: "veh-002",
    counterpartyId: "cnt-003",
    startDate: "2026-11-11",
    route: routes[7],
    freightRatePerKm: 76,
    paymentForm: "F1",
    paid: false,
    lossMaking: false,
  },
  {
    tripNumber: "TR-2026-0141",
    vehicleId: "veh-003",
    counterpartyId: "cnt-001",
    startDate: "2026-11-19",
    route: routes[0],
    freightRatePerKm: 66,
    paymentForm: "F2",
    paid: false,
    lossMaking: false,
  },
];

function buildGeneratedTrips(data: Dataset) {
  const rates = taxRatesFromSettings();
  for (const plan of tripPlans) {
    const vehicle = findVehicle(plan.vehicleId);
    const counterparty = findCounterparty(plan.counterpartyId);
    const driver = drivers.find((d) => d.defaultVehicleId === plan.vehicleId) ?? drivers[0];
    const distanceEmptyKm = randInt(25, 80);
    const totalKm = plan.route.distanceLoadedKm + distanceEmptyKm;
    const tripDays = Math.min(5, Math.max(1, Math.ceil(totalKm / 620)));
    const endDate = addDays(plan.startDate, tripDays - 1);
    const freightAmount = Math.round((plan.route.distanceLoadedKm * plan.freightRatePerKm) / 100) * 100;
    const weightLoadedTons = round1(randFloat(20.4, 24.6));
    const hasShortage = !plan.lossMaking && chance(0.35);
    const weightUnloadedTons = hasShortage
      ? round1(weightLoadedTons - randFloat(0.2, 1.1))
      : weightLoadedTons;
    const paymentDueDate = addDays(endDate, counterparty.paymentTermsDays);
    const lateLimit = Math.min(Math.max(counterparty.paymentTermsDays, 1), 6);

    const trip: TripDraft = {
      id: `trp-${plan.tripNumber.slice(-4)}`,
      tripNumber: plan.tripNumber,
      vehicleId: vehicle.id,
      driverId: driver.id,
      counterpartyId: counterparty.id,
      origin: plan.route.origin,
      destination: plan.route.destination,
      startDate: plan.startDate,
      endDate,
      tripDays,
      distanceLoadedKm: plan.route.distanceLoadedKm,
      distanceEmptyKm,
      odometerStartKm: null,
      odometerEndKm: null,
      cargoDescription: plan.route.cargoDescription,
      cargoType: plan.route.cargoType,
      cargoQuantity: plan.route.cargoQuantity,
      weightLoadedTons,
      weightUnloadedTons,
      weightDiffTons: round1(weightUnloadedTons - weightLoadedTons),
      shortageNote: hasShortage ? pick(shortageNotes) : null,
      freightAmount,
      currency: "UAH",
      exchangeRate: 1,
      paymentForm: plan.paymentForm,
      taxRatePercent: rates[plan.paymentForm],
      status: "completed",
      paymentStatus: plan.paid ? "paid" : "pending",
      paymentDueDate,
      paidAt: plan.paid ? addDays(endDate, randInt(0, lateLimit)) : null,
    };

    data.trips.push(trip);
    data.transactions.push(freightIncomeTransaction(trip));
    data.journals.push({
      trip,
      options: {
        fuelShare: plan.lossMaking ? 1.12 : randFloat(0.94, 1.08),
        extraExpenses: plan.lossMaking ? 0 : chance(0.75) ? randInt(1, 2) : 0,
        roadRepair: plan.lossMaking || chance(0.25),
        salary: true,
        perDiem: true,
        paidChance: 0.5,
      },
    });
  }

  // Плановий майбутній рейс: без жодного запису журналу, підсумки мають бути нульовими.
  data.trips.push({
    id: "trp-1047",
    tripNumber: "TR-2026-0147",
    vehicleId: "veh-002",
    driverId: "drv-002",
    counterpartyId: "cnt-002",
    origin: "м. Вінниця",
    destination: "м. Чоп (кордон)",
    startDate: "2026-12-16",
    endDate: null,
    tripDays: 3,
    distanceLoadedKm: 670,
    distanceEmptyKm: 40,
    odometerStartKm: null,
    odometerEndKm: null,
    cargoDescription: "Кукурудза (насипом)",
    cargoType: "bulk",
    cargoQuantity: "насипом (зерновоз)",
    weightLoadedTons: 23.0,
    weightUnloadedTons: null,
    weightDiffTons: 0,
    shortageNote: null,
    freightAmount: 46000,
    currency: "UAH",
    exchangeRate: 1,
    paymentForm: "F2",
    taxRatePercent: 5,
    status: "planned",
    paymentStatus: "pending",
    paymentDueDate: "2026-12-29",
    paidAt: null,
  });
}

/** «Вітринні» рейси 0142–0146 із фіксованими сценаріями (різні статуси та форми оплати). */
function buildShowcaseTrips(): TripDraft[] {
  const rates = taxRatesFromSettings();
  const base: Omit<TripDraft, "taxRatePercent">[] = [
    {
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
      status: "completed",
      paymentStatus: "pending",
      paymentDueDate: "2026-12-08",
      paidAt: null,
    },
    {
      id: "trp-1043",
      tripNumber: "TR-2026-0143",
      vehicleId: "veh-004",
      driverId: "drv-004",
      counterpartyId: "cnt-004",
      origin: "м. Полтава",
      destination: "м. Миколаїв",
      startDate: "2026-12-02",
      endDate: "2026-12-03",
      tripDays: 2,
      distanceLoadedKm: 510,
      distanceEmptyKm: 45,
      odometerStartKm: 614845,
      odometerEndKm: 615400,
      cargoDescription: "Металопрокат",
      cargoType: "standard",
      cargoQuantity: "18 зв’язок",
      weightLoadedTons: 23.0,
      weightUnloadedTons: 23.0,
      weightDiffTons: 0,
      shortageNote: null,
      freightAmount: 36000,
      currency: "UAH",
      exchangeRate: 1,
      paymentForm: "F3",
      status: "completed",
      paymentStatus: "paid",
      paymentDueDate: "2026-12-03",
      paidAt: "2026-12-03",
    },
    {
      id: "trp-1044",
      tripNumber: "TR-2026-0144",
      vehicleId: "veh-003",
      driverId: "drv-003",
      counterpartyId: "cnt-003",
      origin: "м. Дніпро",
      destination: "м. Львів",
      startDate: "2026-12-04",
      endDate: null,
      tripDays: 3,
      distanceLoadedKm: 930,
      distanceEmptyKm: 80,
      odometerStartKm: 437890,
      odometerEndKm: null,
      cargoDescription: "Охолоджена продукція",
      cargoType: "refrigerated",
      cargoQuantity: "33 палети",
      weightLoadedTons: 21.4,
      weightUnloadedTons: null,
      weightDiffTons: 0,
      shortageNote: null,
      freightAmount: 74500,
      currency: "UAH",
      exchangeRate: 1,
      paymentForm: "F1",
      status: "in_progress",
      paymentStatus: "pending",
      paymentDueDate: "2026-12-14",
      paidAt: null,
    },
    {
      id: "trp-1045",
      tripNumber: "TR-2026-0145",
      vehicleId: "veh-002",
      driverId: "drv-002",
      counterpartyId: "cnt-002",
      origin: "м. Вінниця",
      destination: "м. Чорноморськ",
      startDate: "2026-12-05",
      endDate: "2026-12-06",
      tripDays: 2,
      distanceLoadedKm: 440,
      distanceEmptyKm: 60,
      odometerStartKm: 511800,
      odometerEndKm: 512300,
      cargoDescription: "Кукурудза (насипом)",
      cargoType: "bulk",
      cargoQuantity: "насипом",
      weightLoadedTons: 22.5,
      weightUnloadedTons: 21.7,
      weightDiffTons: -0.8,
      shortageNote: "Нестача на вагах терміналу",
      freightAmount: 52000,
      currency: "UAH",
      exchangeRate: 1,
      paymentForm: "F2",
      status: "completed",
      paymentStatus: "pending",
      paymentDueDate: "2026-12-15",
      paidAt: null,
    },
    {
      id: "trp-1046",
      tripNumber: "TR-2026-0146",
      vehicleId: "veh-001",
      driverId: "drv-001",
      counterpartyId: "cnt-001",
      origin: "м. Київ",
      destination: "м. Одеса",
      startDate: "2026-12-07",
      endDate: null,
      tripDays: 2,
      distanceLoadedKm: 485,
      distanceEmptyKm: 35,
      odometerStartKm: 684520,
      odometerEndKm: null,
      cargoDescription: "Будівельні матеріали (палети)",
      cargoType: "palletized",
      cargoQuantity: "28 палет",
      weightLoadedTons: 22.0,
      weightUnloadedTons: null,
      weightDiffTons: 0,
      shortageNote: null,
      freightAmount: 48000,
      currency: "UAH",
      exchangeRate: 1,
      paymentForm: "F1",
      status: "in_progress",
      paymentStatus: "paid",
      paymentDueDate: "2026-12-07",
      paidAt: "2026-12-07",
    },
  ];

  return base.map((trip) => ({
    ...trip,
    taxRatePercent: rates[trip.paymentForm],
  }));
}

function buildShowcaseJournal(trips: TripDraft[], data: Dataset) {
  for (const trip of trips) {
    if (lockedTrips.has(trip.id) || trip.status === "planned") continue;
    data.transactions.push(freightIncomeTransaction(trip));
    const hasAuthoredSalary = data.payouts.some((p) => p.tripId === trip.id && p.payoutType === "salary");
    const hasAuthoredPerDiem = data.payouts.some((p) => p.tripId === trip.id && p.payoutType === "per_diem");
    data.journals.push({
      trip,
      options: {
        fuelShare: randFloat(0.96, 1.06),
        extraExpenses: chance(0.8) ? randInt(1, 2) : 0,
        roadRepair: trip.id === "trp-1045" || trip.id === "trp-1046" ? chance(0.5) : false,
        salary: !hasAuthoredSalary,
        perDiem: !hasAuthoredPerDiem,
        paidChance: 0.25,
      },
    });
  }
}

/** Рядки, закріплені за E2E-фікстурами та сценаріями «вітрини». */
function authoredRecords(data: Dataset) {
  data.maintenance.push({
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
    transaction: {
      id: "fin-903",
      date: "2026-11-27",
      type: "expense",
      category: "repair",
      amountUah: 1850,
      paymentForm: "F3",
      status: "completed",
      description: "Шиномонтаж колеса причепа в дорозі (Умань), рейс TR-2026-0142",
      tripId: "trp-1042",
      vehicleId: "veh-001",
      driverId: "drv-001",
      maintenanceRecordId: "mnt-088",
    },
  });
  data.maintenance.push({
    id: "mnt-089",
    vehicleId: "veh-004",
    tripId: "trp-1043",
    date: "2026-12-03",
    serviceType: "repair",
    description: "Заміна гальмівних колодок і пневмокрана на трасі",
    serviceStationName: "СТО «Південь-Трак»",
    odometerKm: 615380,
    partsCostUah: 9200,
    laborCostUah: 3800,
    totalCostUah: 13000,
    paymentForm: "F3",
    transaction: {
      id: "fin-906",
      date: "2026-12-03",
      type: "expense",
      category: "repair",
      amountUah: 13000,
      paymentForm: "F3",
      status: "completed",
      description: "Заміна гальмівних колодок і пневмокрана, рейс TR-2026-0143",
      tripId: "trp-1043",
      vehicleId: "veh-004",
      driverId: "drv-004",
      maintenanceRecordId: "mnt-089",
    },
  });
  data.maintenance.push({
    id: "mnt-090",
    vehicleId: "veh-004",
    tripId: null,
    date: "2026-12-09",
    serviceType: "planned_to",
    description: "Планове ТО-2: заміна олиї та фільтрів після заміни колодок",
    serviceStationName: "СТО «Південь-Трак»",
    odometerKm: 615400,
    partsCostUah: 6400,
    laborCostUah: 2600,
    totalCostUah: 9000,
    paymentForm: "F1",
    transaction: {
      id: "fin-910",
      date: "2026-12-09",
      type: "expense",
      category: "repair",
      amountUah: 9000,
      paymentForm: "F1",
      status: "completed",
      description: "Планове ТО-2 Scania R450 (AA 8820 HT), поза рейсом",
      tripId: null,
      vehicleId: "veh-004",
      driverId: null,
      maintenanceRecordId: "mnt-090",
    },
  });

  data.payouts.push(
    {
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
    {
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
    {
      id: "pay-303",
      driverId: "drv-002",
      tripId: "trp-1045",
      date: "2026-12-06",
      payoutType: "salary",
      amountUah: 4000,
      paymentForm: "F3",
      isPaid: false,
      comment: "500 км x 8 грн/км",
    },
    {
      id: "pay-304",
      driverId: "drv-004",
      tripId: "trp-1043",
      date: "2026-12-03",
      payoutType: "salary",
      amountUah: 4500,
      paymentForm: "F3",
      isPaid: true,
      comment: "Фіксована ставка за рейс",
    },
    {
      id: "pay-305",
      driverId: "drv-002",
      tripId: null,
      date: "2026-12-08",
      payoutType: "bonus",
      amountUah: 2000,
      paymentForm: "F3",
      isPaid: true,
      comment: "Премія за економію пального",
    },
    {
      id: "pay-306",
      driverId: "drv-001",
      tripId: null,
      date: "2026-12-09",
      payoutType: "deduction",
      amountUah: 800,
      paymentForm: "F3",
      isPaid: true,
      comment: "Утримання за простою під навантаженням",
    }
  );

  data.transactions.push(
    {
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
    {
      id: "fin-902",
      date: "2026-11-26",
      type: "expense",
      category: "fuel",
      amountUah: 11270,
      paymentForm: "F1",
      status: "completed",
      description: "Заправка ДП 200 л по паливній картці, рейс TR-2026-0142",
      tripId: "trp-1042",
      vehicleId: "veh-001",
      driverId: "drv-001",
      fuelLiters: 200,
      fuelPricePerLiter: 56.35,
      fuelStationName: "WOG",
    },
    {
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
    {
      id: "fin-907",
      date: "2026-12-03",
      type: "expense",
      category: "salary",
      amountUah: 4500,
      paymentForm: "F3",
      status: "completed",
      description: "Виплата ЗП Ткаченко О.В. по рейсу TR-2026-0143",
      tripId: "trp-1043",
      vehicleId: "veh-004",
      driverId: "drv-004",
      driverPayoutId: "pay-304",
    },
    {
      id: "fin-911",
      date: "2026-12-08",
      type: "expense",
      category: "bonus",
      amountUah: 2000,
      paymentForm: "F3",
      status: "completed",
      description: "Премія Мельник А.В. за економію пального",
      tripId: null,
      vehicleId: null,
      driverId: "drv-002",
      driverPayoutId: "pay-305",
    }
  );
}

/**
 * Одометри згенерованих рейсів відмотуються від першого «вітринного» рейса
 * назад у часі: кожен наступний рейс починається рівно там, де зупинився попередній.
 */
function applyOdometerChains(trips: TripDraft[]) {
  for (const vehicle of vehicles) {
    const own = trips.filter((t) => t.vehicleId === vehicle.id);
    const authored = own
      .filter((t) => t.odometerStartKm !== null)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    let cursor = authored.length > 0 ? authored[0].odometerStartKm! : vehicle.currentOdometerKm;
    const open = own
      .filter((t) => t.odometerStartKm === null)
      .sort((a, b) => b.startDate.localeCompare(a.startDate));
    for (const trip of open) {
      const totalKm = trip.distanceLoadedKm + trip.distanceEmptyKm;
      if (trip.status === "completed") {
        trip.odometerEndKm = cursor;
        trip.odometerStartKm = cursor - totalKm;
        cursor = trip.odometerStartKm;
      } else {
        trip.odometerStartKm = cursor;
        trip.odometerEndKm = null;
      }
    }
  }
}

let cachedRates: TaxRates | null = null;
function taxRatesFromSettings(): TaxRates {
  if (cachedRates) return cachedRates;
  // Сид читає ставки з AppSettings; для генерації до запису використовуємо
  // значення по замовчуванню, які збігаються з налаштуваннями проєкту.
  cachedRates = { F1: 20, F2: 5, F3: 0 };
  return cachedRates;
}

function hashOwnerPassword(plainPassword: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(plainPassword, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function wipe() {
  await prisma.financialTransaction.deleteMany();
  await prisma.driverPayout.deleteMany();
  await prisma.maintenanceRecord.deleteMany();
  await prisma.trip.deleteMany();
  await prisma.vehicle.deleteMany();
  await prisma.driver.deleteMany();
  await prisma.counterparty.deleteMany();
}

async function main() {
  const defaultPassword = process.env.OWNER_INITIAL_PASSWORD ?? "admin1234";
  const settings = await prisma.appSettings.upsert({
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
      lastBackupAt: null,
    },
  });
  cachedRates = {
    F1: settings.taxRateF1Percent,
    F2: settings.taxRateF2Percent,
    F3: settings.taxRateF3Percent,
  };

  await wipe();

  for (const c of counterparties) {
    await prisma.counterparty.create({ data: c });
  }
  for (const v of vehicles) {
    await prisma.vehicle.create({ data: v });
  }
  for (const d of drivers) {
    await prisma.driver.create({ data: d });
  }

  const data: Dataset = {
    trips: [],
    transactions: [],
    payouts: [],
    maintenance: [],
    journals: [],
  };

  authoredRecords(data);
  const showcase = buildShowcaseTrips();
  buildGeneratedTrips(data);
  data.trips.unshift(...showcase);
  buildShowcaseJournal(showcase, data);
  applyOdometerChains(data.trips);
  for (const item of data.journals) {
    generateTripJournal(item.trip, item.options, data);
  }

  for (const trip of data.trips) {
    await prisma.trip.create({ data: { ...trip, totalExpensesUah: 0, netProfitUah: 0 } });
  }
  for (const payout of data.payouts) {
    await prisma.driverPayout.create({ data: payout });
  }
  for (const record of data.maintenance) {
    await prisma.maintenanceRecord.create({
      data: {
        id: record.id,
        vehicleId: record.vehicleId,
        tripId: record.tripId,
        date: record.date,
        serviceType: record.serviceType,
        description: record.description,
        serviceStationName: record.serviceStationName,
        odometerKm: record.odometerKm,
        partsCostUah: record.partsCostUah,
        laborCostUah: record.laborCostUah,
        totalCostUah: record.totalCostUah,
        paymentForm: record.paymentForm,
      },
    });
  }

  const transactions = [...data.transactions];
  for (const record of data.maintenance) {
    transactions.push(record.transaction);
  }

  // Кожне виплачене нарахування має рядок у журналі. Утримання закривається
  // від'ємною витратою: своєї виплати воно не має, а готівку водієві зменшує.
  for (const payout of data.payouts) {
    if (!payout.isPaid) continue;
    if (transactions.some((t) => t.driverPayoutId === payout.id)) continue;
    const trip = payout.tripId ? data.trips.find((t) => t.id === payout.tripId) : null;
    const isDeduction = payout.payoutType === "deduction";
    const label = isDeduction
      ? "Утримання"
      : payout.payoutType === "salary"
        ? "Виплата ЗП"
        : payout.payoutType === "per_diem"
          ? "Виплата відрядних"
          : "Премія";
    transactions.push({
      id: nextTxId(),
      date: payout.date,
      type: "expense",
      category: payout.payoutType === "deduction" ? "other" : payout.payoutType,
      amountUah: isDeduction ? -payout.amountUah : payout.amountUah,
      paymentForm: payout.paymentForm,
      status: "completed",
      description: `${label} ${driverShortNames[payout.driverId] ?? ""}${trip ? ` по рейсу ${trip.tripNumber}` : ""}`,
      tripId: payout.tripId,
      vehicleId: trip?.vehicleId ?? null,
      driverId: payout.driverId,
      driverPayoutId: payout.id,
    });
  }

  for (const tx of transactions) {
    await prisma.financialTransaction.create({ data: tx });
  }

  // Підсумки — тільки з реєстра, тією самою функцією, що й у застосунку.
  for (const trip of data.trips) {
    const totals = await computeTripTotals(prisma, trip.id);
    await prisma.trip.update({ where: { id: trip.id }, data: totals });
  }

  await verify();
  await printSummary();
}

async function verify() {
  const problems: string[] = [];
  const rates = taxRatesFromSettings();
  const trips = await prisma.trip.findMany({
    include: {
      financialTransactions: true,
      driverPayouts: true,
      maintenanceRecords: true,
    },
  });

  for (const trip of trips) {
    const roadExpenses = round2(
      trip.financialTransactions
        .filter((t) => t.type === "expense" && t.driverPayoutId === null)
        .reduce((sum, t) => sum + t.amountUah, 0)
    );
    const payoutExpenses = round2(
      trip.driverPayouts
        .filter((p) => p.payoutType === "salary" || p.payoutType === "per_diem")
        .reduce((sum, p) => sum + p.amountUah, 0)
    );
    const expectedExpenses = round2(roadExpenses + payoutExpenses);
    const freightAmount = round2(trip.freightAmount * trip.exchangeRate);
    const tax = round2((freightAmount * rates[trip.paymentForm as PaymentForm]) / 100);
    const expectedProfit = round2(freightAmount - tax - expectedExpenses);

    if (trip.totalExpensesUah !== expectedExpenses) {
      problems.push(`${trip.tripNumber}: витрати ${trip.totalExpensesUah} ≠ ${expectedExpenses} за журналом`);
    }
    if (trip.netProfitUah !== expectedProfit) {
      problems.push(`${trip.tripNumber}: прибуток ${trip.netProfitUah} ≠ ${expectedProfit} за журналом`);
    }
    if (trip.taxRatePercent !== rates[trip.paymentForm as PaymentForm]) {
      problems.push(`${trip.tripNumber}: ставка ${trip.taxRatePercent}% не відповідає ${trip.paymentForm}`);
    }

    const freight = trip.financialTransactions.filter((t) => t.type === "income");
    if (trip.status === "planned") {
      if (trip.financialTransactions.length > 0) {
        problems.push(`${trip.tripNumber}: плановий рейс не повинен мати записів журналу`);
      }
      if (trip.totalExpensesUah !== 0) {
        problems.push(`${trip.tripNumber}: у планового рейса ще немає витрат`);
      }
      if (trip.netProfitUah !== round2(freightAmount - tax)) {
        problems.push(
          `${trip.tripNumber}: плановий прибуток ${trip.netProfitUah} ≠ ${round2(freightAmount - tax)} (фрахт мінус податок)`
        );
      }
    } else {
      if (freight.length !== 1) {
        problems.push(`${trip.tripNumber}: очікується рівно 1 дохід «Фрахт», фактично ${freight.length}`);
      }
      if (freight.some((t) => t.amountUah !== freightAmount)) {
        problems.push(`${trip.tripNumber}: сума фрахту в журналі не збігається з рейсом`);
      }
      if (roadExpenses === 0) {
        problems.push(`${trip.tripNumber}: у рейса немає жодного видатку в журналі`);
      }
      if (trip.paymentStatus === "paid" && freight.some((t) => t.status !== "completed")) {
        problems.push(`${trip.tripNumber}: рейс оплачений, але фрахт у журналі не проведено`);
      }
      if (trip.paymentStatus === "pending" && freight.some((t) => t.status !== "pending")) {
        problems.push(`${trip.tripNumber}: рейс очікує оплати, але фрахт уже проведено`);
      }
    }

    for (const record of trip.maintenanceRecords) {
      if (!trip.financialTransactions.some((t) => t.maintenanceRecordId === record.id)) {
        problems.push(`${trip.tripNumber}: ремонт ${record.id} без транзакції у «Фінансах»`);
      }
    }
  }

  for (const vehicle of vehicles) {
    const own = trips.filter((t) => t.vehicleId === vehicle.id);
    const maxEnd = Math.max(0, ...own.map((t) => t.odometerEndKm ?? t.odometerStartKm ?? 0));
    if (maxEnd > vehicle.currentOdometerKm) {
      problems.push(
        `${vehicle.plateNumber}: одометр рейса ${maxEnd} км > поточного ${vehicle.currentOdometerKm} км`
      );
    }
    const closed = own
      .filter((t) => t.odometerStartKm !== null && t.odometerEndKm !== null)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    for (let index = 1; index < closed.length; index += 1) {
      const previous = closed[index - 1];
      const current = closed[index];
      if (current.odometerStartKm! < previous.odometerEndKm!) {
        problems.push(
          `${vehicle.plateNumber}: ланцюг одометрів розірваний (${current.tripNumber} після ${previous.tripNumber})`
        );
      }
    }
  }

  const orphanTx = await prisma.financialTransaction.count({
    where: { tripId: { not: null }, trip: { is: null } },
  });
  const orphanPayouts = await prisma.driverPayout.count({
    where: { tripId: { not: null }, trip: { is: null } },
  });
  if (orphanTx > 0) problems.push(`Транзакцій із неіснуючим рейсом: ${orphanTx}`);
  if (orphanPayouts > 0) problems.push(`Нарахувань із неіснуючим рейсом: ${orphanPayouts}`);

  const linkedPayoutRows = await prisma.financialTransaction.count({
    where: { driverPayoutId: { not: null } },
  });
  const paidPayouts = await prisma.driverPayout.count({
    where: { isPaid: true },
  });
  if (linkedPayoutRows !== paidPayouts) {
    problems.push(
      `Виплачених нарахувань ${paidPayouts}, а рядків у журналі з прив'язкою: ${linkedPayoutRows}`
    );
  }

  const showcase = trips.find((t) => t.tripNumber === "TR-2026-0142");
  if (
    !showcase ||
    showcase.totalExpensesUah !== 19660 ||
    showcase.netProfitUah !== 20240 ||
    showcase.maintenanceRecords.length !== 1 ||
    showcase.driverPayouts.length !== 2 ||
    showcase.financialTransactions.length !== 4
  ) {
    problems.push(
      "TR-2026-0142 — фікстура E2E (t02-db-seed, db-schema): має лишитися 4 записи журналу, 1 ремонт, 2 нарахування, 19660/20240"
    );
  }

  const loss = trips.find((t) => t.tripNumber === "TR-2026-0138");
  if (!loss || loss.netProfitUah >= 0) {
    problems.push("TR-2026-0138 — демонстраційний збитковий рейс має мати від’ємний чистий прибуток");
  }

  if (problems.length > 0) {
    throw new Error(`Сид сформував неузгоджені дані:\n  - ${problems.join("\n  - ")}`);
  }
}

async function printSummary() {
  const trips = await prisma.trip.findMany({
    orderBy: { startDate: "asc" },
    include: {
      vehicle: { select: { plateNumber: true } },
      driver: { select: { fullName: true } },
      financialTransactions: true,
    },
  });
  const sum = async (where: Parameters<typeof prisma.financialTransaction.aggregate>[0]["where"]) =>
    round2((await prisma.financialTransaction.aggregate({ _sum: { amountUah: true }, where }))._sum.amountUah ?? 0);

  const income = await sum({ type: "income", status: "completed" });
  const expenses = await sum({ type: "expense" });
  const debt = await sum({ type: "income", status: "pending" });
  const unpaidPayouts = round2(
    (await prisma.driverPayout.aggregate({ _sum: { amountUah: true }, where: { isPaid: false } }))
      ._sum.amountUah ?? 0
  );
  const losses = trips.filter((t) => t.netProfitUah < 0).map((t) => t.tripNumber);

  console.log("Демонстраційні дані перегенеровано — усі підсумки рейсів взяті з журналу «Фінанси»:\n");
  for (const trip of trips) {
    const fuel = round2(
      trip.financialTransactions
        .filter((t) => t.category === "fuel")
        .reduce((sum2, t) => sum2 + t.amountUah, 0)
    );
    console.log(
      `  ${trip.tripNumber}  ${trip.startDate}  ${trip.vehicle.plateNumber.padEnd(11)}  ` +
        `${trip.driver.fullName.split(" ")[0].padEnd(12)}  ${trip.paymentForm}  ` +
        `дохід ${String(trip.freightAmount).padStart(8)}  витрати ${String(trip.totalExpensesUah).padStart(9)}  ` +
        `(паливо ${String(fuel).padStart(8)})  прибуток ${String(trip.netProfitUah).padStart(9)}  ` +
        `${trip.status}/${trip.paymentStatus}`
    );
  }
  console.log(
    `\n  Рейсів: ${trips.length}. Журнал: надходження ${income} ₴, витрати ${expenses} ₴, ` +
      `дебіторка ${debt} ₴, борг водіям ${unpaidPayouts} ₴.` +
      (losses.length > 0 ? `\n  Збиткові рейси: ${losses.join(", ")}` : "")
  );
}

main()
  .catch((err) => {
    console.error("Seed error:", err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
