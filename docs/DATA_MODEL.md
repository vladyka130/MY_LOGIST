# Проєктування моделі даних (Data Model) — My-LOGIST (MVP)

Цей документ описує структуру даних для MVP-версії вебзастосунку **My-LOGIST** (аудит вантажних перевезень для власника автопарку на 3–10 важковозів). Модель повністю узгоджена з **User Flow**, **Screen Map** та **Feature List**, зокрема враховує результати системного аудиту:
* розділення нарахованого доходу та фактично отриманої оплати (контроль дебіторки по **Ф1 / Ф2 / Ф3**);
* м’яке архівування (`isArchived`) замість фізичного видалення ТЗ, водіїв і замовників для збереження історичної цілісності звітів;
* єдиний журнал фінансових операцій (`FinancialTransaction`) як «єдине джерело правди» для модуля **«Фінанси»** без подвійного підрахунку.

---

## 1. Перелік сутностей (Entities) для MVP

Для реалізації всіх модулів MVP (*Рейси, Фінанси, Парк, Водії, Налаштування*) визначено **8 сутностей**:

1. **`Vehicle`** — транспортний засіб (тягач / вантажівка з прив’язкою базового причепа).
2. **`Driver`** — водій автопарку (контакти, схема нарахування ЗП та добових).
3. **`Counterparty`** — фірма-замовник або експедитор (джерело замовлень та умови оплати).
4. **`Trip`** — вантажний рейс (ядро системи: маршрут, кілометраж, вантаж, тоннаж завантаження/вивантаження, фрахт, форма оплати Ф1/Ф2/Ф3, статус оплати, розрахункова маржа).
5. **`FinancialTransaction`** — фінансова операція (усі доходи та витрати: оплати фрахтів, ПММ, стоянки, ремонти, виплати водіям).
6. **`MaintenanceRecord`** — запис про ремонт, планове ТО або купівлю запчастин для конкретного ТЗ.
7. **`DriverPayout`** — нарахування та виплати водію (зарплата за рейс, відрядні, премії, утримання).
8. **`AppSettings`** — конфігурація застосунку (податкові ставки для Ф1/Ф2/Ф3, базові добові, захист доступу `/login`, метадані резервного копіювання).

---

## 2. Опис полів кожної сутності

### 2.1. `Vehicle` (Транспортний засіб — модуль «Парк»)

| Поле | Тип даних | Обов’язковість | Опис та обмеження |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID) | Обов’язкове (PK) | Унікальний ідентифікатор ТЗ |
| `plateNumber` | `string` | Обов’язкове (Unique) | Державний номер тягача (напр., `AA 4821 KO`) |
| `trailerPlateNumber` | `string \| null` | Необов’язкове | Держномер закріпленого напівпричепа |
| `brand` | `string` | Обов’язкове | Марка ТЗ (напр., `DAF`, `MAN`, `Volvo`) |
| `model` | `string` | Обов’язкове | Модель (напр., `XF 105.460`) |
| `year` | `number` | Обов’язкове | Рік випуску (`1990–2030`) |
| `vin` | `string` | Обов’язкове (Unique) | VIN-код (17 символів) |
| `currentOdometerKm` | `number` | Обов’язкове | Поточний загальний пробіг у км (`>= 0`) |
| `fuelNormPer100Km` | `number` | Обов’язкове | Базова норма витрати пального (`л / 100 км`, `> 0`) |
| `status` | `VehicleStatus` | Обов’язкове | Стан: `'active' \| 'in_trip' \| 'maintenance'` |
| `notes` | `string \| null` | Необов’язкове | Примітки (страховка, ТО, технічні особливості) |
| `isArchived` | `boolean` | Обов’язкове | Soft Delete (за замовчуванням `false`) |
| `createdAt` | `string` (ISO 8601) | Обов’язкове | Дата й час створення запису |
| `updatedAt` | `string` (ISO 8601) | Обов’язкове | Дата й час останнього оновлення |

---

### 2.2. `Driver` (Водій — модуль «Водії»)

| Поле | Тип даних | Обов’язковість | Опис та обмеження |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID) | Обов’язкове (PK) | Унікальний ідентифікатор водія |
| `fullName` | `string` | Обов’язкове | ПІБ водія |
| `phone` | `string` | Обов’язкове | Контактний телефон (напр., `+380671234567`) |
| `address` | `string \| null` | Необов’язкове | Адреса проживання |
| `defaultVehicleId` | `string \| null` (FK) | Необов’язкове | Закріплений тягач (`Vehicle.id`) |
| `salaryScheme` | `SalaryScheme` | Обов’язкове | Схема ЗП: `'percent_freight' \| 'per_km' \| 'fixed_trip'` |
| `salaryRate` | `number` | Обов’язкове | Ставка ЗП (% від фрахту, грн/км або грн/рейс, `>= 0`) |
| `perDiemRateUah` | `number` | Обов’язкове | Ставка добових (відрядних) у грн/день (`>= 0`) |
| `status` | `DriverStatus` | Обов’язкове | Стан: `'available' \| 'in_trip' \| 'vacation'` |
| `notes` | `string \| null` | Необов’язкове | Додаткові примітки (категорії прав, документи) |
| `isArchived` | `boolean` | Обов’язкове | Soft Delete (за замовчуванням `false`) |
| `createdAt` | `string` (ISO 8601) | Обов’язкове | Дата створення |
| `updatedAt` | `string` (ISO 8601) | Обов’язкове | Дата оновлення |

---

### 2.3. `Counterparty` (Фірма-замовник / експедитор)

| Поле | Тип даних | Обов’язковість | Опис та обмеження |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID) | Обов’язкове (PK) | Унікальний ідентифікатор контрагента |
| `name` | `string` | Обов’язкове | Назва фірми-замовника або експедитора |
| `edrpou` | `string \| null` | Необов’язкове | Код ЄДРПОУ / ІПН |
| `contactPerson` | `string \| null` | Необов’язкове | Ім’я логіста / менеджера |
| `phone` | `string \| null` | Необов’язкове | Телефон для зв’язку |
| `sourceChannel` | `OrderSource` | Обов’язкове | Джерело: `'direct' \| 'lardi' \| 'della' \| 'forwarder' \| 'other'` |
| `defaultPaymentForm` | `PaymentForm` | Обов’язкове | Типова форма оплати: `'F1' \| 'F2' \| 'F3'` |
| `paymentTermsDays` | `number` | Обов’язкове | Стандартна відстрочка оплати в днях (`>= 0`) |
| `isArchived` | `boolean` | Обов’язкове | Soft Delete (за замовчуванням `false`) |
| `createdAt` | `string` (ISO 8601) | Обов’язкове | Дата створення |

---

### 2.4. `Trip` (Вантажний рейс — модуль «Рейси»)

| Поле | Тип даних | Обов’язковість | Опис та обмеження |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID) | Обов’язкове (PK) | Унікальний ідентифікатор рейсу |
| `tripNumber` | `string` | Обов’язкове (Unique) | Читабельний номер рейсу (напр., `TR-2026-0142`) |
| `clientRequestId` | `string \| null` | Необов’язкове (Unique) | Ключ ідемпотентності форми створення рейсу (захист від дублікатів при повторній відправці, напр. після збою мережі) |
| `vehicleId` | `string` (FK) | Обов’язкове | Посилання на тягач (`Vehicle.id`) |
| `driverId` | `string` (FK) | Обов’язкове | Посилання на водія (`Driver.id`) |
| `counterpartyId` | `string` (FK) | Обов’язкове | Посилання на фірму-замовника (`Counterparty.id`) |
| `origin` | `string` | Обов’язкове | Місце завантаження (Точка А) |
| `destination` | `string` | Обов’язкове | Місце вивантаження (Точка Б) |
| `startDate` | `string` (ISO Date) | Обов’язкове | Дата виїзду / завантаження |
| `endDate` | `string \| null` | Необов’язкове | Дата завершення / вивантаження |
| `tripDays` | `number` | Обов’язкове | Кількість днів у відрядженні (`>= 1`) |
| `distanceLoadedKm` | `number` | Обов’язкове | Комерційний пробіг із вантажем у км (`> 0`) |
| `distanceEmptyKm` | `number` | Обов’язкове | Холостий пробіг (подача) у км (`>= 0`) |
| `odometerStartKm` | `number \| null` | Необов’язкове | Показання одометра на старті |
| `odometerEndKm` | `number \| null` | Необов’язкове | Показання одометра на фініші |
| `cargoDescription` | `string` | Обов’язкове | Опис вантажу (напр., `Пшениця 2 класу`) |
| `cargoType` | `CargoType` | Обов’язкове | Характер: `'standard' \| 'bulk' \| 'refrigerated' \| 'adr' \| 'oversized' \| 'palletized'` |
| `cargoQuantity` | `string \| null` | Необов’язкове | Кількість місць/палет (напр., `33 палети` або `насипом`) |
| `weightLoadedTons` | `number` | Обов’язкове | Тоннаж на завантаженні (`> 0`) |
| `weightUnloadedTons` | `number \| null` | Необов’язкове | Тоннаж на вивантаженні (`>= 0`) |
| `weightDiffTons` | `number` | Обов’язкове | Розрахункова різниця (`weightUnloaded - weightLoaded`) |
| `shortageNote` | `string \| null` | Необов’язкове | Коментар у разі нестачі вантажу |
| `freightAmount` | `number` | Обов’язкове | Ціна доставки (фрахт) у `currency` (`> 0`) |
| `currency` | `Currency` | Обов’язкове | Валюта: `'UAH' \| 'EUR' \| 'USD'` |
| `exchangeRate` | `number` | Обов’язкове | Курс до UAH (для UAH = `1`) |
| `paymentForm` | `PaymentForm` | Обов’язкове | Форма оплати: `'F1' \| 'F2' \| 'F3'` |
| `taxRatePercent` | `number` | Обов’язкове | Зафіксований % податку/комісії на момент рейсу |
| `status` | `TripStatus` | Обов’язкове | Статус рейсу: `'planned' \| 'in_progress' \| 'completed' \| 'cancelled'` |
| `paymentStatus` | `PaymentStatus` | Обов’язкове | Статус оплати: `'pending' \| 'paid' \| 'overdue'` |
| `paymentDueDate` | `string \| null` | Необов’язкове | Планова дата надходження коштів |
| `paidAt` | `string \| null` | Необов’язкове | Фактична дата отримання оплати |
| `totalExpensesUah` | `number` | Обов’язкове | Кешована сума витрат рейсу в UAH |
| `netProfitUah` | `number` | Обов’язкове | Кешований чистий прибуток рейсу в UAH |
| `createdAt` | `string` (ISO 8601) | Обов’язкове | Дата створення |
| `updatedAt` | `string` (ISO 8601) | Обов’язкове | Дата оновлення |

---

### 2.5. `FinancialTransaction` (Фінансова операція — модуль «Фінанси»)

| Поле | Тип даних | Обов’язковість | Опис та обмеження |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID) | Обов’язкове (PK) | Унікальний ідентифікатор операції |
| `date` | `string` (ISO Date) | Обов’язкове | Дата операції |
| `type` | `TransactionType` | Обов’язкове | Тип: `'income' \| 'expense'` |
| `category` | `TransactionCategory` | Обов’язкове | Категорія: `'freight' \| 'fuel' \| 'salary' \| 'per_diem' \| 'bonus' \| 'repair' \| 'parking' \| 'toll' \| 'other'` |
| `amountUah` | `number` | Обов’язкове | Сума операції у гривнях (`> 0`) |
| `paymentForm` | `PaymentForm` | Обов’язкове | Форма розрахунку: `'F1' \| 'F2' \| 'F3'` |
| `status` | `'pending' \| 'completed'` | Обов’язкове | Статус проведення (`pending` для очікуваного фрахту) |
| `description` | `string` | Обов’язкове | Призначення платежу / коментар |
| `tripId` | `string \| null` (FK) | Необов’язкове | Прив’язка до рейсу (`Trip.id`) |
| `vehicleId` | `string \| null` (FK) | Необов’язкове | Прив’язка до ТЗ (`Vehicle.id`) |
| `driverId` | `string \| null` (FK) | Необов’язкове | Прив’язка до водія (`Driver.id`) |
| `counterpartyId` | `string \| null` (FK) | Необов’язкове | Прив’язка до замовника (`Counterparty.id`) |
| `fuelLiters` | `number \| null` | Необов’язкове | Кількість літрів (заповнюється для `category === 'fuel'`) |
| `fuelPricePerLiter` | `number \| null` | Необов’язкове | Ціна за 1 л (для `category === 'fuel'`) |
| `fuelStationName` | `string \| null` | Необов’язкове | Назва АЗС (напр., `WOG`, `OKKO`) |
| `maintenanceRecordId` | `string \| null` (FK) | Необов’язкове | Зв’язок із записом ремонту (`MaintenanceRecord.id`) |
| `driverPayoutId` | `string \| null` (FK) | Необов’язкове | Зв’язок із виплатою водію (`DriverPayout.id`) |
| `createdAt` | `string` (ISO 8601) | Обов’язкове | Дата створення |

---

### 2.6. `MaintenanceRecord` (Ремонти, ТО та запчастини — картка ТЗ)

| Поле | Тип даних | Обов’язковість | Опис та обмеження |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID) | Обов’язкове (PK) | Унікальний ідентифікатор ремонту |
| `vehicleId` | `string` (FK) | Обов’язкове | Посилання на ТЗ (`Vehicle.id`) |
| `tripId` | `string \| null` (FK) | Необов’язкове | Посилання на рейс (якщо ремонт стався в дорозі) |
| `date` | `string` (ISO Date) | Обов’язкове | Дата виконання робіт / купівлі деталей |
| `serviceType` | `MaintenanceType` | Обов’язкове | Тип: `'planned_to' \| 'repair' \| 'parts_purchase' \| 'tires'` |
| `description` | `string` | Обов’язкове | Опис поломки та перелік запчастин |
| `serviceStationName` | `string \| null` | Необов’язкове | Назва СТО або постачальника запчастин |
| `odometerKm` | `number` | Обов’язкове | Пробіг ТЗ на момент ремонту |
| `partsCostUah` | `number` | Обов’язкове | Вартість запчастин у грн (`>= 0`) |
| `laborCostUah` | `number` | Обов’язкове | Вартість робіт СТО у грн (`>= 0`) |
| `totalCostUah` | `number` | Обов’язкове | Загальна вартість (`partsCostUah + laborCostUah`) |
| `paymentForm` | `PaymentForm` | Обов’язкове | Форма оплати: `'F1' \| 'F2' \| 'F3'` |
| `createdAt` | `string` (ISO 8601) | Обов’язкове | Дата створення |

---

### 2.7. `DriverPayout` (Зарплата, відрядні, премії та утримання — картка водія)

| Поле | Тип даних | Обов’язковість | Опис та обмеження |
| :--- | :--- | :--- | :--- |
| `id` | `string` (UUID) | Обов’язкове (PK) | Унікальний ідентифікатор нарахування |
| `driverId` | `string` (FK) | Обов’язкове | Посилання на водія (`Driver.id`) |
| `tripId` | `string \| null` (FK) | Необов’язкове | Посилання на рейс (якщо прив’язано до конкретного рейсу) |
| `date` | `string` (ISO Date) | Обов’язкове | Дата нарахування або виплати |
| `payoutType` | `PayoutType` | Обов’язкове | Тип: `'salary' \| 'per_diem' \| 'bonus' \| 'deduction'` |
| `amountUah` | `number` | Обов’язкове | Сума у грн (`> 0`; для `deduction` віднімається при розрахунку) |
| `paymentForm` | `PaymentForm` | Обов’язкове | Форма виплати (зазвичай `'F3'` або `'F2'`) |
| `isPaid` | `boolean` | Обов’язкове | Чи фактично видано кошти на руки (`true / false`) |
| `comment` | `string \| null` | Необов’язкове | Пояснення (напр., *«Премія за економію пального»*) |
| `createdAt` | `string` (ISO 8601) | Обов’язкове | Дата створення |

---

### 2.8. `AppSettings` (Налаштування системи — екран `/settings`)

| Поле | Тип даних | Обов’язковість | Опис та обмеження |
| :--- | :--- | :--- | :--- |
| `id` | `'singleton'` | Обов’язкове (PK) | Єдиний запис налаштувань |
| `companyName` | `string` | Обов’язкове | Назва автопарку / ФОП власника |
| `taxRateF1Percent` | `number` | Обов’язкове | Ефективний % податку/витрат для Ф1 (напр., `20`) |
| `taxRateF2Percent` | `number` | Обов’язкове | Ефективний % податку/витрат для Ф2 (напр., `5`) |
| `taxRateF3Percent` | `number` | Обов’язкове | Ефективний % комісії для Ф3 (напр., `0`) |
| `defaultPerDiemUah` | `number` | Обов’язкове | Базова ставка добових по Україні у грн |
| `authPasswordHash` | `string` | Обов’язкове | Хеш пароля/PIN-коду власника для `/login` |
| `lastBackupAt` | `string \| null` | Необов’язкове | Дата останнього локального резервного копіювання БД |

---

## 3. Зв’язки між сутностями (Relationships)

| Зв’язок | Тип | Пояснення бізнес-логіки та цілісності даних |
| :--- | :--- | :--- |
| `Vehicle` → `Trip` | **1 : N** | Один тягач виконує багато рейсів; кожен рейс закріплено за одним ТЗ. При видаленні ТЗ із рейсами діє Soft Delete (`isArchived = true`). |
| `Driver` → `Trip` | **1 : N** | Один водій виконує багато рейсів; кожен рейс має відповідального водія. |
| `Vehicle` → `Driver` | **1 : 0..N** | За тягачем може бути закріплено основного водія (`defaultVehicleId`), але в рейсі водій може пересісти на інше авто. |
| `Counterparty` → `Trip` | **1 : N** | Одна фірма-замовник може замовляти багато рейсів; кожен рейс має одного замовника. |
| `Trip` → `FinancialTransaction` | **1 : N** | Один рейс породжує кілька транзакцій (фрахт-дохід, заправки ПММ, стоянка, дорожні витрати). |
| `Vehicle` → `MaintenanceRecord` | **1 : N** | Кожна вантажівка має власну історію ремонтів, ТО та запчастин. |
| `Trip` → `MaintenanceRecord` | **0..1 : N** | Позаплановий ремонт у дорозі (Alt Flow 2) прив’язується як до ТЗ, так і до конкретного рейсу; планове ТО має `tripId = null`. |
| `MaintenanceRecord` → `FinancialTransaction` | **1 : 1** | Кожен ремонт автоматично формує витратну операцію у модулі «Фінанси» (`maintenanceRecordId`), щоб уникнути подвійного вводу. |
| `Driver` → `DriverPayout` | **1 : N** | Для кожного водія ведеться журнал нарахувань (ЗП, відрядні, премії, утримання). |
| `Trip` → `DriverPayout` | **0..1 : N** | Нарахування ЗП і добових прив’язуються до рейсу; загальна премія або утримання можуть бути без `tripId`. |
| `DriverPayout` → `FinancialTransaction` | **1 : 0..1** | Щойно виплата позначена як `isPaid = true`, вона відображається в журналі фактичних витрат `FinancialTransaction`. |

---

## 4. TypeScript-інтерфейси (`src/types/models.ts`)

```typescript
// ==========================================
// Переліки та доменні типи (Enums / Unions)
// ==========================================

export type PaymentForm = 'F1' | 'F2' | 'F3';

export type Currency = 'UAH' | 'EUR' | 'USD';

export type VehicleStatus = 'active' | 'in_trip' | 'maintenance';

export type DriverStatus = 'available' | 'in_trip' | 'vacation';

export type SalaryScheme = 'percent_freight' | 'per_km' | 'fixed_trip';

export type OrderSource = 'direct' | 'lardi' | 'della' | 'forwarder' | 'other';

export type CargoType =
  | 'standard'
  | 'bulk'
  | 'refrigerated'
  | 'adr'
  | 'oversized'
  | 'palletized';

export type TripStatus = 'planned' | 'in_progress' | 'completed' | 'cancelled';

export type PaymentStatus = 'pending' | 'paid' | 'overdue';

export type TransactionType = 'income' | 'expense';

export type TransactionCategory =
  | 'freight'
  | 'fuel'
  | 'salary'
  | 'per_diem'
  | 'bonus'
  | 'repair'
  | 'parking'
  | 'toll'
  | 'other';

export type MaintenanceType = 'planned_to' | 'repair' | 'parts_purchase' | 'tires';

export type PayoutType = 'salary' | 'per_diem' | 'bonus' | 'deduction';
// 'advance' — історичний тип: нові аванси не створюються, але наявні записи можуть його містити

// ==========================================
// Основні сутності (Entities)
// ==========================================

export interface Vehicle {
  id: string;
  plateNumber: string;
  trailerPlateNumber: string | null;
  brand: string;
  model: string;
  year: number;
  vin: string;
  currentOdometerKm: number;
  fuelNormPer100Km: number;
  status: VehicleStatus;
  notes: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Driver {
  id: string;
  fullName: string;
  phone: string;
  address: string | null;
  defaultVehicleId: string | null;
  salaryScheme: SalaryScheme;
  salaryRate: number;
  perDiemRateUah: number;
  status: DriverStatus;
  notes: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Counterparty {
  id: string;
  name: string;
  edrpou: string | null;
  contactPerson: string | null;
  phone: string | null;
  sourceChannel: OrderSource;
  defaultPaymentForm: PaymentForm;
  paymentTermsDays: number;
  isArchived: boolean;
  createdAt: string;
}

export interface Trip {
  id: string;
  tripNumber: string;
  clientRequestId: string | null;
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
  cargoType: CargoType;
  cargoQuantity: string | null;
  weightLoadedTons: number;
  weightUnloadedTons: number | null;
  weightDiffTons: number;
  shortageNote: string | null;
  freightAmount: number;
  currency: Currency;
  exchangeRate: number;
  paymentForm: PaymentForm;
  taxRatePercent: number;
  status: TripStatus;
  paymentStatus: PaymentStatus;
  paymentDueDate: string | null;
  paidAt: string | null;
  totalExpensesUah: number;
  netProfitUah: number;
  createdAt: string;
  updatedAt: string;
}

export interface FinancialTransaction {
  id: string;
  date: string;
  type: TransactionType;
  category: TransactionCategory;
  amountUah: number;
  paymentForm: PaymentForm;
  status: 'pending' | 'completed';
  description: string;
  tripId: string | null;
  vehicleId: string | null;
  driverId: string | null;
  counterpartyId: string | null;
  fuelLiters: number | null;
  fuelPricePerLiter: number | null;
  fuelStationName: string | null;
  maintenanceRecordId: string | null;
  driverPayoutId: string | null;
  createdAt: string;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  tripId: string | null;
  date: string;
  serviceType: MaintenanceType;
  description: string;
  serviceStationName: string | null;
  odometerKm: number;
  partsCostUah: number;
  laborCostUah: number;
  totalCostUah: number;
  paymentForm: PaymentForm;
  createdAt: string;
}

export interface DriverPayout {
  id: string;
  driverId: string;
  tripId: string | null;
  date: string;
  payoutType: PayoutType;
  amountUah: number;
  paymentForm: PaymentForm;
  isPaid: boolean;
  comment: string | null;
  createdAt: string;
}

export interface AppSettings {
  id: 'singleton';
  companyName: string;
  taxRateF1Percent: number;
  taxRateF2Percent: number;
  taxRateF3Percent: number;
  defaultPerDiemUah: number;
  authPasswordHash: string;
  lastBackupAt: string | null;
}
```

---

## 5. Приклади заповнених об’єктів (реальний бізнес-кейс)

Нижче наведено узгоджений набір об’єктів для одного завершеного рейсу (**Вінниця → Одеса**, перевезення зерна з невеликою нестачею, формою оплати **Ф2**, заправкою на АЗС, ремонтом колеса в дорозі та нарахуванням ЗП/відрядних водію):

```json
{
  "vehicle": {
    "id": "veh-001",
    "plateNumber": "AA 4821 KO",
    "trailerPlateNumber": "AA 9104 XT",
    "brand": "DAF",
    "model": "XF 105.460",
    "year": 2016,
    "vin": "XLRTE47MS0E948215",
    "currentOdometerKm": 684520,
    "fuelNormPer100Km": 33.5,
    "status": "active",
    "notes": "Планове ТО на 690 000 км, страховка дійсна до 15.05.2027",
    "isArchived": false,
    "createdAt": "2026-01-10T09:00:00Z",
    "updatedAt": "2026-11-28T18:40:00Z"
  },
  "driver": {
    "id": "drv-001",
    "fullName": "Коваленко Сергій Петрович",
    "phone": "+380674512289",
    "address": "м. Вінниця, вул. Келецька, 45",
    "defaultVehicleId": "veh-001",
    "salaryScheme": "percent_freight",
    "salaryRate": 12,
    "perDiemRateUah": 500,
    "status": "available",
    "notes": "Категорії C, CE, ADR",
    "isArchived": false,
    "createdAt": "2026-01-10T09:15:00Z",
    "updatedAt": "2026-11-28T18:40:00Z"
  },
  "counterparty": {
    "id": "cnt-001",
    "name": "ТОВ «АгроЛогістик-Південь»",
    "edrpou": "41289451",
    "contactPerson": "Олена Марченко",
    "phone": "+380503129940",
    "sourceChannel": "lardi",
    "defaultPaymentForm": "F2",
    "paymentTermsDays": 10,
    "isArchived": false,
    "createdAt": "2026-03-05T11:20:00Z"
  },
  "trip": {
    "id": "trp-1042",
    "tripNumber": "TR-2026-0142",
    "clientRequestId": null,
    "vehicleId": "veh-001",
    "driverId": "drv-001",
    "counterpartyId": "cnt-001",
    "origin": "м. Вінниця (Елеватор)",
    "destination": "м. Одеса (Термінал Чорноморськ)",
    "startDate": "2026-11-26",
    "endDate": "2026-11-28",
    "tripDays": 3,
    "distanceLoadedKm": 435,
    "distanceEmptyKm": 45,
    "odometerStartKm": 684040,
    "odometerEndKm": 684520,
    "cargoDescription": "Пшениця фуражна (насипом)",
    "cargoType": "bulk",
    "cargoQuantity": "насипом (зерновоз)",
    "weightLoadedTons": 22.5,
    "weightUnloadedTons": 22.3,
    "weightDiffTons": -0.2,
    "shortageNote": "Допустима похибка вагів терміналу (0.89%)",
    "freightAmount": 42000,
    "currency": "UAH",
    "exchangeRate": 1,
    "paymentForm": "F2",
    "taxRatePercent": 5,
    "status": "completed",
    "paymentStatus": "pending",
    "paymentDueDate": "2026-12-08",
    "paidAt": null,
    "totalExpensesUah": 19660,
    "netProfitUah": 20240,
    "createdAt": "2026-11-26T07:30:00Z",
    "updatedAt": "2026-11-28T18:40:00Z"
  },
  "maintenanceRecord": {
    "id": "mnt-088",
    "vehicleId": "veh-001",
    "tripId": "trp-1042",
    "date": "2026-11-27",
    "serviceType": "tires",
    "description": "Ремонт бічного проколу правого колеса причепа на трасі М-05",
    "serviceStationName": "Шиномонтаж «Траса 24/7» (Умань)",
    "odometerKm": 684260,
    "partsCostUah": 650,
    "laborCostUah": 1200,
    "totalCostUah": 1850,
    "paymentForm": "F3",
    "createdAt": "2026-11-27T14:10:00Z"
  },
  "driverPayouts": [
    {
      "id": "pay-301",
      "driverId": "drv-001",
      "tripId": "trp-1042",
      "date": "2026-11-28",
      "payoutType": "salary",
      "amountUah": 5040,
      "paymentForm": "F3",
      "isPaid": false,
      "comment": "12% від фрахту 42 000 грн",
      "createdAt": "2026-11-28T18:40:00Z"
    },
    {
      "id": "pay-302",
      "driverId": "drv-001",
      "tripId": "trp-1042",
      "date": "2026-11-26",
      "payoutType": "per_diem",
      "amountUah": 1500,
      "paymentForm": "F3",
      "isPaid": true,
      "comment": "Відрядні: 3 дні x 500 грн",
      "createdAt": "2026-11-26T07:45:00Z"
    }
  ],
  "financialTransactions": [
    {
      "id": "fin-901",
      "date": "2026-11-28",
      "type": "income",
      "category": "freight",
      "amountUah": 42000,
      "paymentForm": "F2",
      "status": "pending",
      "description": "Фрахт по рейсу TR-2026-0142 (очікує оплати до 08.12.2026)",
      "tripId": "trp-1042",
      "vehicleId": "veh-001",
      "driverId": "drv-001",
      "counterpartyId": "cnt-001",
      "fuelLiters": null,
      "fuelPricePerLiter": null,
      "fuelStationName": null,
      "maintenanceRecordId": null,
      "driverPayoutId": null,
      "createdAt": "2026-11-28T18:40:00Z"
    },
    {
      "id": "fin-902",
      "date": "2026-11-26",
      "type": "expense",
      "category": "fuel",
      "amountUah": 11270,
      "paymentForm": "F1",
      "status": "completed",
      "description": "Заправка ДП 200 л по паливній картці",
      "tripId": "trp-1042",
      "vehicleId": "veh-001",
      "driverId": "drv-001",
      "counterpartyId": null,
      "fuelLiters": 200,
      "fuelPricePerLiter": 56.35,
      "fuelStationName": "WOG",
      "maintenanceRecordId": null,
      "driverPayoutId": null,
      "createdAt": "2026-11-26T09:12:00Z"
    },
    {
      "id": "fin-903",
      "date": "2026-11-27",
      "type": "expense",
      "category": "repair",
      "amountUah": 1850,
      "paymentForm": "F3",
      "status": "completed",
      "description": "Шиномонтаж колеса причепа в дорозі (Умань)",
      "tripId": "trp-1042",
      "vehicleId": "veh-001",
      "driverId": "drv-001",
      "counterpartyId": null,
      "fuelLiters": null,
      "fuelPricePerLiter": null,
      "fuelStationName": null,
      "maintenanceRecordId": "mnt-088",
      "driverPayoutId": null,
      "createdAt": "2026-11-27T14:10:00Z"
    }
  ],
  "appSettings": {
    "id": "singleton",
    "companyName": "ФОП Власник Автопарку (My-LOGIST)",
    "taxRateF1Percent": 20,
    "taxRateF2Percent": 5,
    "taxRateF3Percent": 0,
    "defaultPerDiemUah": 500,
    "authPasswordHash": "$2b$10$exampleHashedOwnerPassword...",
    "lastBackupAt": "2026-12-01T21:00:00Z"
  }
}
```

> **Пояснення розрахунку чистого прибутку у прикладі:**
> Фрахт (`42 000`) − податок Ф2 5% (`2 100`) − ПММ (`11 270`) − ремонт у дорозі (`1 850`) − ЗП водія 12% (`5 040`) − відрядні (`1 500`) = **`20 240 грн`** чистого прибутку.

---

## 6. ER-діаграма (Mermaid)

```mermaid
erDiagram
    VEHICLE ||--o{ TRIP : "виконує"
    VEHICLE ||--o{ DRIVER : "закріплений (default)"
    VEHICLE ||--o{ MAINTENANCE_RECORD : "обслуговується"
    VEHICLE ||--o{ FINANCIAL_TRANSACTION : "витрати/доходи авто"

    DRIVER ||--o{ TRIP : "керує"
    DRIVER ||--o{ DRIVER_PAYOUT : "отримує нарахування"
    DRIVER ||--o{ FINANCIAL_TRANSACTION : "пов'язані операції"

    COUNTERPARTY ||--o{ TRIP : "замовляє"
    COUNTERPARTY ||--o{ FINANCIAL_TRANSACTION : "розрахунки"

    TRIP ||--o{ FINANCIAL_TRANSACTION : "породжує"
    TRIP ||--o{ DRIVER_PAYOUT : "нараховує ЗП/добові"
    TRIP ||--o{ MAINTENANCE_RECORD : "ремонт у дорозі"

    MAINTENANCE_RECORD ||--o| FINANCIAL_TRANSACTION : "фіксує витрату"
    DRIVER_PAYOUT ||--o| FINANCIAL_TRANSACTION : "фіксує виплату"

    VEHICLE {
        string id PK
        string plateNumber UK
        string trailerPlateNumber
        string brand
        string model
        int year
        string vin UK
        int currentOdometerKm
        float fuelNormPer100Km
        string status
        boolean isArchived
    }

    DRIVER {
        string id PK
        string fullName
        string phone
        string address
        string defaultVehicleId FK
        string salaryScheme
        float salaryRate
        float perDiemRateUah
        string status
        boolean isArchived
    }

    COUNTERPARTY {
        string id PK
        string name
        string edrpou
        string contactPerson
        string phone
        string sourceChannel
        string defaultPaymentForm
        int paymentTermsDays
        boolean isArchived
    }

    TRIP {
        string id PK
        string tripNumber UK
        string clientRequestId UK
        string vehicleId FK
        string driverId FK
        string counterpartyId FK
        string origin
        string destination
        date startDate
        date endDate
        int tripDays
        int distanceLoadedKm
        int distanceEmptyKm
        string cargoDescription
        string cargoType
        float weightLoadedTons
        float weightUnloadedTons
        float weightDiffTons
        float freightAmount
        string currency
        string paymentForm
        string status
        string paymentStatus
        float totalExpensesUah
        float netProfitUah
    }

    FINANCIAL_TRANSACTION {
        string id PK
        date date
        string type
        string category
        float amountUah
        string paymentForm
        string status
        string description
        string tripId FK
        string vehicleId FK
        string driverId FK
        string counterpartyId FK
        float fuelLiters
        float fuelPricePerLiter
        string fuelStationName
        string maintenanceRecordId FK
        string driverPayoutId FK
    }

    MAINTENANCE_RECORD {
        string id PK
        string vehicleId FK
        string tripId FK
        date date
        string serviceType
        string description
        int odometerKm
        float partsCostUah
        float laborCostUah
        float totalCostUah
        string paymentForm
    }

    DRIVER_PAYOUT {
        string id PK
        string driverId FK
        string tripId FK
        date date
        string payoutType
        float amountUah
        string paymentForm
        boolean isPaid
        string comment
    }

    APP_SETTINGS {
        string id PK
        string companyName
        float taxRateF1Percent
        float taxRateF2Percent
        float taxRateF3Percent
        float defaultPerDiemUah
        string authPasswordHash
        datetime lastBackupAt
    }
```
