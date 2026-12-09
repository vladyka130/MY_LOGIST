import { z } from "zod";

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
  "advance",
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

export const driverPayoutSettleSchema = z.object({
  action: z.enum(["mark_paid", "settle"]),
  payoutId: z.string().optional(),
  paymentForm: paymentFormSchema.default("F3"),
});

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
