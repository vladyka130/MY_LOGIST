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
