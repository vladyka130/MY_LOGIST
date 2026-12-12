import { z } from "zod";

/**
 * Розпізнає число, введене в українській локалі: «1 234,56», «1234,56», «0.5».
 * Повертає `null`, якщо рядок не є числом, — тоді схема дасть звичну помилку.
 */
export function parseUaNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") return null;
  const normalized = value
    .replace(/\s/g, "")
    .replace(",", ".");
  if (normalized.length === 0) return null;
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * `z.coerce.number()` втрачає коми в рядках (`"1234,56"` → `NaN`).
 * Ця нормалізація лишає поведінку незмінною для всього, що вже працювало
 * (порожній рядок, `null`, число, «1234.56»), і лише додає підтримку коми.
 */
function normalizeNumericInput(value: unknown): unknown {
  if (typeof value !== "string") return value;
  const trimmed = value.trim();
  if (trimmed.length === 0) return value;
  const parsed = parseUaNumber(trimmed);
  return parsed === null ? value : parsed;
}

const uaCoerceNumber = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess(normalizeNumericInput, schema);

export const paymentFormSchema = z.enum(["F1", "F2", "F3"], {
  errorMap: () => ({ message: "Оберіть форму оплати: Ф1, Ф2 або Ф3" }),
});

export const vehicleStatusSchema = z.enum(["active", "in_trip", "maintenance"]);

export const vehicleCreateSchema = z.object({
  plateNumber: z
    .string()
    .trim()
    .min(4, "Вкажіть державний номер ТЗ (мінімум 4 символи)")
    .max(20, "Держномер занадто довгий")
    .transform((v) => v.toUpperCase()),
  trailerPlateNumber: z
    .string()
    .trim()
    .max(20, "Держномер причепа занадто довгий")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v.toUpperCase() : null)),
  brand: z
    .string()
    .trim()
    .min(2, "Вкажіть марку ТЗ")
    .max(50, "Назва марки занадто довга"),
  model: z
    .string()
    .trim()
    .min(1, "Вкажіть модель ТЗ")
    .max(60, "Назва моделі занадто довга"),
  year: z.coerce
    .number({ invalid_type_error: "Рік випуску має бути числом" })
    .int("Рік випуску має бути цілим числом")
    .min(1990, "Рік випуску має бути не менше 1990")
    .max(2030, "Рік випуску має бути не більше 2030"),
  vin: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .refine((v) => v.length === 17, {
      message: "VIN-код має складатися рівно з 17 символів",
    }),
  currentOdometerKm: z.coerce
    .number({ invalid_type_error: "Пробіг має бути числом" })
    .int("Пробіг має бути цілим числом")
    .min(0, "Пробіг не може бути від’ємним"),
  fuelNormPer100Km: z.coerce
    .number({ invalid_type_error: "Норма витрати ПММ має бути числом" })
    .positive("Норма витрати ПММ має бути більшою за 0"),
  status: vehicleStatusSchema.default("active"),
  notes: z
    .string()
    .trim()
    .max(500, "Примітки занадто довгі")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const vehicleUpdateSchema = vehicleCreateSchema.partial();

export const maintenanceTypeSchema = z.enum([
  "planned_to",
  "repair",
  "parts_purchase",
  "tires",
]);

export const maintenanceCreateSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Оберіть коректну дату (РРРР-ММ-ДД)"),
  serviceType: maintenanceTypeSchema,
  description: z
    .string()
    .trim()
    .min(3, "Опишіть виконані роботи або запчастини")
    .max(500, "Опис занадто довгий"),
  serviceStationName: z
    .string()
    .trim()
    .max(120, "Назва СТО занадто довга")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  odometerKm: z.coerce
    .number({ invalid_type_error: "Пробіг має бути числом" })
    .int("Пробіг має бути цілим числом")
    .min(0, "Пробіг не може бути від’ємним"),
  partsCostUah: z.coerce
    .number({ invalid_type_error: "Вартість запчастин має бути числом" })
    .min(0, "Вартість запчастин не може бути від’ємною"),
  laborCostUah: z.coerce
    .number({ invalid_type_error: "Вартість робіт має бути числом" })
    .min(0, "Вартість робіт не може бути від’ємною"),
  paymentForm: paymentFormSchema,
  tripId: z.string().optional().nullable(),
});

export const salarySchemeSchema = z.enum([
  "percent_freight",
  "per_km",
  "fixed_trip",
]);

export const driverStatusSchema = z.enum(["available", "in_trip", "vacation"]);

const driverBaseSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(3, "Вкажіть ПІБ водія (мінімум 3 символи)")
    .max(120, "ПІБ занадто довге"),
  phone: z
    .string()
    .trim()
    .min(7, "Вкажіть коректний номер телефону")
    .max(30, "Номер телефону занадто довгий"),
  address: z
    .string()
    .trim()
    .max(200, "Адреса занадто довга")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  defaultVehicleId: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  salaryScheme: salarySchemeSchema.default("percent_freight"),
  salaryRate: z.coerce
    .number({ invalid_type_error: "Ставка ЗП має бути числом" })
    .min(0, "Ставка ЗП не може бути від’ємною"),
  perDiemRateUah: z.coerce
    .number({ invalid_type_error: "Ставка добових має бути числом" })
    .min(0, "Ставка добових не може бути від’ємною"),
  status: driverStatusSchema.default("available"),
  notes: z
    .string()
    .trim()
    .max(500, "Примітки занадто довгі")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const driverCreateSchema = driverBaseSchema.superRefine((data, ctx) => {
  if (data.salaryScheme === "percent_freight" && data.salaryRate > 100) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["salaryRate"],
      message: "Відсоткова ставка ЗП не може перевищувати 100%",
    });
  }
});

export const driverUpdateSchema = driverBaseSchema
  .partial()
  .superRefine((data, ctx) => {
    if (
      data.salaryScheme === "percent_freight" &&
      data.salaryRate !== undefined &&
      data.salaryRate > 100
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["salaryRate"],
        message: "Відсоткова ставка ЗП не може перевищувати 100%",
      });
    }
  });

export const payoutTypeSchema = z.enum([
  "salary",
  "per_diem",
  "bonus",
  "deduction",
]);

export const driverPayoutCreateSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Оберіть коректну дату (РРРР-ММ-ДД)"),
  payoutType: payoutTypeSchema,
  amountUah: z.coerce
    .number({ invalid_type_error: "Сума має бути числом" })
    .positive("Сума має бути більшою за 0"),
  paymentForm: paymentFormSchema,
  isPaid: z.boolean().default(false),
  comment: z
    .string()
    .trim()
    .max(300, "Коментар занадто довгий")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  tripId: z.string().optional().nullable(),
});

const settleDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Оберіть коректну дату (РРРР-ММ-ДД)")
  .optional();

/** Спільне правило для всіх фільтрів періоду в застосунку. */
function assertPeriodOrder(
  data: { dateFrom?: string; dateTo?: string },
  ctx: z.RefinementCtx
) {
  if (data.dateFrom && data.dateTo && data.dateFrom > data.dateTo) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["dateFrom"],
      message: "Дата «від» не може бути пізнішою за дату «до»",
    });
  }
}

const settleCommon = {
  paymentForm: paymentFormSchema.default("F3"),
  dateFrom: settleDate,
  dateTo: settleDate,
};

/**
 * Виплата водієві: `mark_paid` закриває одне конкретне нарахування,
 * `settle` — усі невиплачені в межах обраного періоду. Період обов'язковий
 * для узгодження з кнопкою «Виплатити залишок», яка показує фільтрований борг.
 */
export const driverPayoutSettleSchema = z
  .discriminatedUnion("action", [
    z.object({
      action: z.literal("mark_paid"),
      payoutId: z
        .string()
        .trim()
        .min(1, "Вкажіть нарахування, яке позначаєте виплаченим"),
      ...settleCommon,
    }),
    z.object({
      action: z.literal("settle"),
      ...settleCommon,
    }),
  ])
  .superRefine(assertPeriodOrder);

/** Фільтр періоду в картці водія: даті ставимо ті самі вимоги, що й до виплати. */
export const driverDetailQuerySchema = z
  .object({
    dateFrom: settleDate,
    dateTo: settleDate,
  })
  .superRefine(assertPeriodOrder);

export type DriverDetailQuery = z.infer<typeof driverDetailQuerySchema>;

export const orderSourceSchema = z.enum([
  "direct",
  "lardi",
  "della",
  "forwarder",
  "other",
]);

export const counterpartyCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Вкажіть назву фірми-замовника")
    .max(150, "Назва занадто довга"),
  edrpou: z
    .string()
    .trim()
    .max(20, "Код ЄДРПОУ / ІПН занадто довгий")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  contactPerson: z
    .string()
    .trim()
    .max(100, "Ім’я контакту занадто довге")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  phone: z
    .string()
    .trim()
    .max(30, "Телефон занадто довгий")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  sourceChannel: orderSourceSchema.default("direct"),
  defaultPaymentForm: paymentFormSchema.default("F2"),
  paymentTermsDays: z.coerce
    .number({ invalid_type_error: "Відстрочка має бути числом" })
    .int("Кількість днів має бути цілим числом")
    .min(0, "Відстрочка не може бути від’ємною")
    .max(365, "Відстрочка занадто велика")
    .default(0),
});

export const counterpartyUpdateSchema = counterpartyCreateSchema.partial();

export const tripStatusSchema = z.enum([
  "planned",
  "in_progress",
  "completed",
  "cancelled",
]);

export const cargoTypeSchema = z.enum([
  "standard",
  "bulk",
  "refrigerated",
  "adr",
  "oversized",
  "palletized",
]);

export const currencySchema = z.enum(["UAH", "EUR", "USD"]);

export const tripExpenseCategorySchema = z.enum(["fuel", "parking", "toll", "other"]);

const optionalText = (maxLength: number, tooLongMessage: string) =>
  z
    .string()
    .trim()
    .max(maxLength, tooLongMessage)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

const optionalIsoDate = (label: string) =>
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, `Оберіть коректну дату (${label})`)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

export const tripExpenseInputSchema = z.object({
  id: z.string().optional(),
  category: tripExpenseCategorySchema,
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Оберіть дату витрати (РРРР-ММ-ДД)")
    .optional()
    .nullable(),
  amountUah: uaCoerceNumber(
    z.coerce
      .number({
        invalid_type_error: "Сума витрати має бути числом більшим за 0",
      })
      .positive("Сума витрати має бути більшою за 0")
      .max(10_000_000, "Сума витрати занадто велика")
  ),
  paymentForm: paymentFormSchema,
  fuelLiters: uaCoerceNumber(
    z.coerce
      .number({ invalid_type_error: "Кількість літрів має бути числом" })
      .positive("Кількість літрів має бути більшою за 0")
      .optional()
      .nullable()
  ),
  fuelStationName: optionalText(60, "Назва АЗС занадто довга"),
});

export const tripInputSchema = z
  .object({
    vehicleId: z.string().min(1, "Оберіть транспортний засіб"),
    driverId: z.string().min(1, "Оберіть водія"),
    counterpartyId: z.string().min(1, "Оберіть замовника"),
    origin: z
      .string()
      .trim()
      .min(2, "Вкажіть точку А (звідки)")
      .max(120, "Назва населеного пункту занадто довга"),
    destination: z
      .string()
      .trim()
      .min(2, "Вкажіть точку Б (куди)")
      .max(120, "Назва населеного пункту занадто довга"),
    startDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Оберіть дату виїзду"),
    endDate: optionalIsoDate("дата повернення"),
    tripDays: z.coerce
      .number({
        invalid_type_error: "Кількість днів у відрядженні має бути цілим числом від 1",
      })
      .int("Кількість днів у відрядженні має бути цілим числом")
      .min(1, "Кількість днів у відрядженні має бути не менше 1")
      .max(60, "Кількість днів у відрядженні не може перевищувати 60"),
    distanceLoadedKm: z.coerce
      .number({ invalid_type_error: "Кілометраж має бути більшим за 0" })
      .int("Кілометраж має бути цілим числом")
      .positive("Кілометраж має бути більшим за 0"),
    distanceEmptyKm: z.coerce
      .number({
        invalid_type_error: "Кілометраж порожняком не може бути від’ємним",
      })
      .int("Кілометраж порожняком має бути цілим числом")
      .min(0, "Кілометраж порожняком не може бути від’ємним")
      .default(0),
    odometerStartKm: z.coerce
      .number({ invalid_type_error: "Показання одометра має бути числом" })
      .int("Показання одометра має бути цілим числом")
      .min(0, "Показання одометра не може бути від’ємним")
      .optional()
      .nullable(),
    odometerEndKm: z.coerce
      .number({ invalid_type_error: "Показання одометра має бути числом" })
      .int("Показання одометра має бути цілим числом")
      .min(0, "Показання одометра не може бути від’ємним")
      .optional()
      .nullable(),
    cargoDescription: z
      .string()
      .trim()
      .min(2, "Вкажіть опис вантажу")
      .max(300, "Опис вантажу занадто довгий"),
    cargoType: cargoTypeSchema.default("standard"),
    cargoQuantity: optionalText(60, "Кількість вантажу занадто довга"),
    weightLoadedTons: z.coerce
      .number({
        invalid_type_error: "Тоннаж завантаження має бути числом більшим за 0",
      })
      .positive("Тоннаж завантаження має бути більшим за 0")
      .max(100, "Тоннаж завантаження занадто великий"),
    weightUnloadedTons: z.coerce
      .number({
        invalid_type_error: "Тоннаж вивантаження має бути числом від 0",
      })
      .min(0, "Тоннаж вивантаження не може бути від’ємним")
      .max(100, "Тоннаж вивантаження занадто великий")
      .optional()
      .nullable(),
    shortageNote: optionalText(300, "Примітка про нестачу занадто довга"),
    freightAmount: z.coerce
      .number({ invalid_type_error: "Ціна доставки має бути більшою за 0" })
      .positive("Ціна доставки має бути більшою за 0")
      .max(100_000_000, "Ціна доставки занадто велика"),
    currency: currencySchema.default("UAH"),
    exchangeRate: z.coerce
      .number({ invalid_type_error: "Курс має бути числом більшим за 0" })
      .positive("Курс має бути більшим за 0")
      .default(1),
    paymentForm: paymentFormSchema,
    status: tripStatusSchema.default("completed"),
    expenses: z.array(tripExpenseInputSchema).max(30, "Забагато витрат для одного рейса").default([]),
  })
  .superRefine((data, ctx) => {
    if (data.endDate && data.endDate < data.startDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endDate"],
        message: "Дата повернення не може бути раніше за дату виїзду",
      });
    }
    if (data.origin.toLowerCase() === data.destination.toLowerCase()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["destination"],
        message: "Точка Б має відрізнятися від точки А",
      });
    }
    if (
      data.odometerStartKm !== null &&
      data.odometerStartKm !== undefined &&
      data.odometerEndKm !== null &&
      data.odometerEndKm !== undefined &&
      data.odometerEndKm < data.odometerStartKm
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["odometerEndKm"],
        message: "Кінцеве показання одометра не може бути меншим за початкове",
      });
    }
    const seenIds = new Set<string>();
    data.expenses.forEach((expense, index) => {
      if (expense.id) {
        if (seenIds.has(expense.id)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["expenses", index, "id"],
            message: "Витрата дублюється",
          });
        }
        seenIds.add(expense.id);
      }
      if (
        expense.category !== "fuel" &&
        ((expense.fuelLiters ?? null) !== null ||
          (expense.fuelStationName ?? null) !== null)
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["expenses", index, "category"],
          message: "Літри та АЗС вказуються лише для витрати «Пальне»",
        });
      }
    });
  });

export type TripInput = z.infer<typeof tripInputSchema>;
export type TripExpenseInput = z.infer<typeof tripExpenseInputSchema>;

const tripExpenseDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Оберіть коректну дату витрати (РРРР-ММ-ДД)");

const positiveMoney = (message: string) =>
  z.coerce
    .number({ invalid_type_error: message })
    .positive(message)
    .max(10_000_000, "Сума витрати занадто велика");

const nonNegativeMoney = (message: string) =>
  z.coerce
    .number({ invalid_type_error: message })
    .min(0, message)
    .max(10_000_000, "Сума занадто велика");

/** Додавання витрати до існуючого рейса: ПММ, стоянка, проїзд, інше або ремонт у дорозі. */
export const tripExpenseCreateSchema = z
  .discriminatedUnion("category", [
    z.object({
      date: tripExpenseDate,
      category: z.literal("fuel"),
      amountUah: positiveMoney("Сума витрати має бути більшою за 0"),
      paymentForm: paymentFormSchema,
      fuelLiters: z.coerce
        .number({ invalid_type_error: "Кількість літрів має бути числом" })
        .positive("Кількість літрів має бути більшою за 0")
        .optional()
        .nullable(),
      fuelStationName: optionalText(60, "Назва АЗС занадто довга"),
    }),
    z.object({
      date: tripExpenseDate,
      category: z.enum(["parking", "toll", "other"]),
      amountUah: positiveMoney("Сума витрати має бути більшою за 0"),
      paymentForm: paymentFormSchema,
      description: optionalText(300, "Опис витрати занадто довгий"),
    }),
    z.object({
      date: tripExpenseDate,
      category: z.literal("repair"),
      paymentForm: paymentFormSchema,
      description: z
        .string()
        .trim()
        .min(3, "Опишіть поломку або виконані роботи")
        .max(300, "Опис ремонту занадто довгий"),
      serviceStationName: optionalText(120, "Назва СТО занадто довга"),
      odometerKm: z.coerce
        .number({ invalid_type_error: "Пробіг має бути числом" })
        .int("Пробіг має бути цілим числом")
        .min(0, "Пробіг не може бути від’ємним")
        .optional()
        .nullable(),
      partsCostUah: nonNegativeMoney("Вартість запчастин не може бути від’ємною"),
      laborCostUah: nonNegativeMoney("Вартість робіт не може бути від’ємною"),
    }),
  ])
  .superRefine((data, ctx) => {
    if (
      data.category === "repair" &&
      (data.partsCostUah ?? 0) + (data.laborCostUah ?? 0) <= 0
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["partsCostUah"],
        message: "Вкажіть вартість запчастин або робіт",
      });
    }
  });

export type TripExpenseCreateInput = z.infer<typeof tripExpenseCreateSchema>;

export const tripMarkPaidSchema = z.object({
  paidAt: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Оберіть коректну дату оплати (РРРР-ММ-ДД)"),
});

export type TripMarkPaidInput = z.infer<typeof tripMarkPaidSchema>;

// ==========================================
// T11. Модуль «Фінанси»: позарейсові операції та фільтри журналу
// ==========================================

export const transactionStatusSchema = z.enum(["pending", "completed"]);

const financeTransactionDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Оберіть коректну дату операції (РРРР-ММ-ДД)");

const financeMoney = (label: string) =>
  uaCoerceNumber(
    z.coerce
      .number({ invalid_type_error: `Сума ${label} має бути числом` })
      .positive(`Сума ${label} має бути більшою за 0`)
      .max(100_000_000, "Сума операції занадто велика")
  );

const financeOptionalRef = z
  .string()
  .trim()
  .max(40, "Ідентифікатор занадто довгий")
  .optional()
  .nullable();

const financeDescription = z
  .string()
  .trim()
  .max(300, "Опис операції занадто довгий")
  .optional()
  .nullable();

const financeFuelLiters = uaCoerceNumber(
  z.coerce
    .number({ invalid_type_error: "Кількість літрів має бути числом" })
    .positive("Кількість літрів має бути більшою за 0")
    .optional()
    .nullable()
);

const financeFuelStation = z
  .string()
  .trim()
  .max(60, "Назва АЗС занадто довга")
  .optional()
  .nullable();

/**
 * Позарейсова фінансова операція: дохід («Інші надходження») або витрата
 * (ПММ, стоянка, проїзд, інше). Категорії фрахту, ремонтів і виплат водіям
 * створюються лише системою (рейси, ТО, нарахування) — дублювання заборонено.
 */
export const financeTransactionCreateSchema = z
  .discriminatedUnion("type", [
    z.object({
      type: z.literal("income"),
      category: z.literal("other"),
      date: financeTransactionDate,
      amountUah: financeMoney("доходу"),
      paymentForm: paymentFormSchema,
      description: z
        .string()
        .trim()
        .min(3, "Опишіть призначення доходу")
        .max(300, "Опис операції занадто довгий"),
      vehicleId: financeOptionalRef,
      driverId: financeOptionalRef,
      counterpartyId: financeOptionalRef,
    }),
    z.object({
      type: z.literal("expense"),
      category: z.enum(["fuel", "parking", "toll", "other"]),
      date: financeTransactionDate,
      amountUah: financeMoney("витрати"),
      paymentForm: paymentFormSchema,
      description: financeDescription,
      vehicleId: financeOptionalRef,
      driverId: financeOptionalRef,
      counterpartyId: financeOptionalRef,
      fuelLiters: financeFuelLiters,
      fuelStationName: financeFuelStation,
    }),
  ])
  .superRefine((data, ctx) => {
    if (data.type !== "expense") return;
    const liters = data.fuelLiters ?? null;
    const station = (data.fuelStationName ?? "").trim() || null;
    const description = (data.description ?? "").trim();
    if (data.category !== "fuel") {
      if (liters !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fuelLiters"],
          message: "Літри вказуються лише для витрати «Пальне»",
        });
      }
      if (station !== null) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["fuelStationName"],
          message: "АЗС вказується лише для витрати «Пальне»",
        });
      }
      if (description.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["description"],
          message: "Опишіть витрату",
        });
      }
    }
  });

export type FinanceTransactionCreateInput = z.infer<
  typeof financeTransactionCreateSchema
>;

export const financeTransactionUpdateSchema = z.object({
  date: financeTransactionDate.optional(),
  amountUah: financeMoney("операції").optional(),
  paymentForm: paymentFormSchema.optional(),
  category: z.enum(["fuel", "parking", "toll", "other"]).optional(),
  description: financeDescription,
  vehicleId: financeOptionalRef,
  driverId: financeOptionalRef,
  counterpartyId: financeOptionalRef,
  fuelLiters: financeFuelLiters,
  fuelStationName: financeFuelStation,
});

export type FinanceTransactionUpdateInput = z.infer<
  typeof financeTransactionUpdateSchema
>;

export const financeListQuerySchema = z.object({
  dateFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Некоректна дата початку періоду")
    .optional(),
  dateTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Некоректна дата кінця періоду")
    .optional(),
  type: z.enum(["income", "expense"]).optional(),
  category: z
    .enum([
      "freight",
      "fuel",
      "salary",
      "per_diem",
      "bonus",
      "repair",
      "parking",
      "toll",
      "other",
    ])
    .optional(),
  paymentForm: paymentFormSchema.optional(),
  vehicleId: z.string().optional(),
  driverId: z.string().optional(),
  counterpartyId: z.string().optional(),
  status: transactionStatusSchema.optional(),
}).superRefine(assertPeriodOrder);

export type FinanceListQuery = z.infer<typeof financeListQuerySchema>;

export const dashboardQuerySchema = z.object({
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Некоректна дата початку періоду")
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Некоректна дата кінця періоду")
    .optional(),
});

export const tripListQuerySchema = z.object({
  dateFrom: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Некоректна дата початку періоду")
    .optional(),
  dateTo: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Некоректна дата кінця періоду")
    .optional(),
  vehicleId: z.string().optional(),
  driverId: z.string().optional(),
  counterpartyId: z.string().optional(),
  paymentForm: paymentFormSchema.optional(),
  paymentStatus: z.enum(["pending", "paid", "overdue"]).optional(),
  status: tripStatusSchema.optional(),
  search: z.string().trim().max(100, "Пошуковий запит занадто довгий").optional(),
}).superRefine(assertPeriodOrder);

export type TripListQuery = z.infer<typeof tripListQuerySchema>;

/** Перетворює помилки Zod на мапу «шлях поля -> перше повідомлення» (напр. expenses.0.amountUah). */
export function collectZodFieldErrors(issues: z.ZodIssue[]): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join(".") || "form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export const appSettingsUpdateSchema = z.object({
  companyName: z
    .string()
    .trim()
    .min(2, "Вкажіть назву автопарку / ФОП")
    .max(150, "Назва занадто довга")
    .optional(),
  taxRateF1Percent: z.coerce
    .number()
    .min(0, "Ставка Ф1 не може бути від’ємною")
    .max(100, "Ставка Ф1 не може перевищувати 100%")
    .optional(),
  taxRateF2Percent: z.coerce
    .number()
    .min(0, "Ставка Ф2 не може бути від’ємною")
    .max(100, "Ставка Ф2 не може перевищувати 100%")
    .optional(),
  taxRateF3Percent: z.coerce
    .number()
    .min(0, "Ставка Ф3 не може бути від’ємною")
    .max(100, "Ставка Ф3 не може перевищувати 100%")
    .optional(),
  defaultPerDiemUah: z.coerce
    .number()
    .min(0, "Ставка добових не може бути від’ємною")
    .optional(),
  currentPassword: z.string().optional(),
  newPassword: z
    .string()
    .min(6, "Новий пароль має містити щонайменше 6 символів")
    .optional(),
});
