# API-специфікація проєкту My-LOGIST

Документ описує фактичні HTTP-маршрути застосунку **My-LOGIST** (`src/app/api/**`), побудовані на
основі [docs/DATA_MODEL.md](DATA_MODEL.md), [docs/ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md),
[docs/FORMS.md](FORMS.md) та [docs/TASKS.md](TASKS.md).

## Загальні правила та контракти

* **Автентифікація:** усі маршрути `/api/*` (крім `POST /api/auth/login`, `POST /api/auth/logout`,
  `GET /api/auth/me`) захищені сесійною cookie `my_logist_session` (`HttpOnly`, `SameSite=Lax`,
  підпис HMAC-SHA256) у `src/middleware.ts`. Без дійсної сесії повертається `401 Unauthorized`.
* **Заголовки відповідей:** усі API-відповіді містять `Cache-Control: no-store`.
* **Валідація:** єдине джерело правил валідації для клієнта й сервера — `src/lib/validators.ts` (Zod).
* **Сховище даних:** локальна БД **SQLite** через **Prisma ORM** (`src/lib/prisma.ts`) та доменні
  сервіси (`src/lib/trips-service.ts`, `src/lib/finance-service.ts`, `src/lib/dashboard-service.ts`).
  Тимчасове in-memory сховище (`lib/server/store.ts`) не використовується, оскільки бекенд із БД
  реалізовано в T02–T13.
* **Формат відповідей (чинний контракт MVP):**
  * **Успіх:** типізований JSON-об’єкт сутності або колекції (`{ trip }`, `{ trips, summary, options, today }`,
    `{ vehicle }`, `{ vehicles }`, `{ ok: true }`). *(Примітка: у навчальному шаблоні ДЗ використовується
    універсальна обгортка `{ data }` / `{ error: { message, fields } }`; у чинному проєкті збережено
    фактичний контракт MVP, щоб не зламати 10 готових екранів і 250+ тестів.)*
  * **Помилка валідації (`400`) або конфлікту (`409`):** `{ error: string, fieldErrors?: Record<string, string> }`.
  * **Інші помилки (`401`, `404`, `413`, `429`, `500`):** `{ error: string }` — без стектрейсів,
    SQL-запитів чи технічних деталей сервера.
* **Читання JSON-тіла:** маршрути запису читають тіло через `readJsonBody()` (`src/lib/http.ts`):
  некоректний або порожній JSON повертає `400`, перевищення ліміту розміру — `413`.

---

## Основна сутність 1: Рейси (`Trip`)

| Метод | Шлях | Тіло запиту / параметри | Успішна відповідь | Можливі помилки |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/trips` | Query: `search`, `dateFrom`, `dateTo`, `vehicleId`, `driverId`, `counterpartyId`, `paymentForm` (`F1`\|`F2`\|`F3`), `paymentStatus` (`pending`\|`paid`\|`overdue`), `status` (`planned`\|`in_progress`\|`completed`\|`cancelled`) | `200` `{ trips, summary, options, today }` | `400` некоректні параметри фільтрів; `401` неавторизовано; `500` помилка сервера |
| `POST` | `/api/trips` | JSON за `tripInputSchema` (`vehicleId`, `driverId`, `counterpartyId`, `origin`, `destination`, `startDate`, `endDate?`, `tripDays`, `distanceLoadedKm`, `distanceEmptyKm`, `odometerStartKm?`, `odometerEndKm?`, `cargoDescription`, `cargoType`, `cargoQuantity?`, `weightLoadedTons`, `weightUnloadedTons?`, `shortageNote?`, `freightAmount`, `currency`, `exchangeRate`, `paymentForm`, `status`, `expenses[]`). Заголовок `Idempotency-Key` (опційно) | `201` `{ trip }` (або `200` `{ trip }` при повторному запиті з тим самим `Idempotency-Key`) | `400` помилка валідації / некоректний JSON (`{ error, fieldErrors? }`); `401`; `404` не знайдено ТЗ/водія/замовника; `409` конфлікт бізнес-правил; `413` завелике тіло; `500` |
| `GET` | `/api/trips/[id]` | Path: `id` | `200` `{ trip, options, today }` (повна картка рейсу з фінансовою деталізацією, витратами, виплатами водію) | `401`; `404` `{ error: "Рейс не знайдено" }`; `500` |
| `PATCH` | `/api/trips/[id]` | Path: `id`; JSON за `tripInputSchema` (поле `id` у тілі ігнорується схемою) | `200` `{ trip }` | `400` помилка валідації / некоректний JSON; `401`; `404` рейс не знайдено; `409` заблоковано виплаченою ЗП/добовими; `413`; `500` |
| `DELETE` | `/api/trips/[id]` | Path: `id` | `200` `{ ok: true }` (каскадне видалення пов’язаних транзакцій та виплат, якщо немає виплачених нарахувань) | `401`; `404` рейс не знайдено; `409` не можна видалити рейс із виплаченою ЗП/добовими; `500` |
| `POST` | `/api/trips/[id]/expenses` | Path: `id`; JSON за `tripExpenseCreateSchema` (`fuel`, `parking`, `toll`, `other`, `repair`) | `201` `{ trip }` | `400` помилка валідації; `401`; `404`; `500` |
| `POST` | `/api/trips/[id]/mark-paid` | Path: `id`; JSON за `tripMarkPaidSchema` (`paidAt?`) | `200` `{ trip }` | `400`; `401`; `404`; `409` рейс уже оплачено; `500` |

---

## Основна сутність 2: Транспортні засоби (`Vehicle`)

| Метод | Шлях | Тіло запиту / параметри | Успішна відповідь | Можливі помилки |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/vehicles` | Query: `search`, `status` (`ALL`\|`active`\|`in_trip`\|`maintenance`), `includeArchived` (`true`\|`false`) | `200` `{ vehicles }` | `401`; `500` |
| `POST` | `/api/vehicles` | JSON за `vehicleCreateSchema` (`plateNumber`, `trailerPlateNumber?`, `brand`, `model`, `year`, `vin` (рівно 17 символів), `currentOdometerKm`, `fuelNormPer100Km`, `status?`, `notes?`) | `201` `{ vehicle }` | `400` помилка валідації / некоректний JSON (`{ error, fieldErrors? }`); `401`; `409` дублікат держномера або VIN (`{ error, fieldErrors }`); `413`; `500` |
| `GET` | `/api/vehicles/[id]` | Path: `id` | `200` `{ vehicle }` (з історією ремонтів/ТО та рейсів) | `401`; `404` `{ error: "Транспортний засіб не знайдено" }`; `500` |
| `PATCH` | `/api/vehicles/[id]` | Path: `id`; JSON за `vehicleUpdateSchema` (часткове оновлення; `id` ігнорується; `currentOdometerKm` не може бути меншим за поточний) | `200` `{ vehicle }` | `400` помилка валідації / зменшення одометра / некоректний JSON; `401`; `404`; `409` дублікат номера або VIN; `413`; `500` |
| `DELETE` | `/api/vehicles/[id]` | Path: `id` | `200` `{ archived: false, deleted: true }` (якщо історії немає) або `200` `{ archived: true, vehicle, tripsCount, message }` (Soft Delete, якщо є рейси/ремонти/транзакції — AC13) | `401`; `404` `{ error: "Транспортний засіб не знайдено" }`; `500` |
| `POST` | `/api/vehicles/[id]/maintenance` | Path: `id`; JSON за `maintenanceCreateSchema` | `201` `{ maintenance, vehicle }` | `400`; `401`; `404`; `500` |

---

## Інші маршрути MVP (огляд)

Усі перелічені нижче маршрути відповідають задачам `T01–T13` із [docs/TASKS.md](TASKS.md); зайвих
незадокументованих маршрутів немає:

| Модуль | Маршрути | Призначення |
| :--- | :--- | :--- |
| Автентифікація | `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Вхід власника (scrypt + rate-limit `429`), вихід, перевірка сесії |
| Дашборд | `GET /api/dashboard` | Агреговані KPI, дебіторка, розбивка Ф1/Ф2/Ф3 та останні рейси за період |
| Водії | `GET/POST /api/drivers`, `GET/PATCH/DELETE /api/drivers/[id]`, `GET/POST/DELETE /api/drivers/[id]/payouts` | Реєстр водіїв (PII зашифровано AES-256-GCM), Soft Delete, нарахування та виплати ЗП/добових/премій |
| Фінанси | `GET/POST /api/finance`, `PATCH/DELETE /api/finance/[id]` | Єдиний журнал `FinancialTransaction` і позарейсові операції |
| Замовники | `GET/POST /api/counterparties`, `PATCH/DELETE /api/counterparties/[id]` | Довідник контрагентів із Soft Delete |
| Налаштування | `GET/PATCH /api/settings` | Назва компанії, ставки Ф1/Ф2/Ф3, добові за замовчуванням, зміна пароля власника |
| Резервні копії | `GET /api/backup/export`, `POST /api/backup/restore` | Експорт/відновлення JSON усіх 8 сутностей (із перевіркою пароля власника) |
| Система | `GET /api/system/db` | Діагностика підключення локальної БД (для перевірки ізоляції E2E) |

---

## Знайдені проблеми («Зламай своє API»)

| # | Що надсилали | Що відповідав сервер | Як виправили | Коміт |
| :- | :--- | :--- | :--- | :--- |
| 1 | Порожнє тіло (`""`) або синтаксично невалідний JSON (`"{ broken json"`, `"not-json-at-all"`) у `POST /api/trips`, `PATCH /api/trips/[id]`, `POST /api/vehicles`, `PATCH /api/vehicles/[id]` | `500 Internal Server Error` (сирий `request.json()` кидав `SyntaxError`, що потрапляв у загальний `catch`) | Спочатку додано падаючі тести в `tests/api/trips.api.spec.ts` та `tests/api/vehicles.api.spec.ts` (RED: отримано `500` замість `400`). Потім усі 4 обробники переведено на захищене читання `readJsonBody(request)` із `src/lib/http.ts`: тепер некоректний/порожній JSON повертає `400` (`"Тіло запиту не є коректним JSON"`), а перевищення ліміту тіла — `413` (`BodyTooLargeError`). Тести зелені (GREEN). | `1a971ee` |

> **Перевірені сценарії, які API уже обробляло коректно:** рядок замість числа (`400` + `fieldErrors`),
> пробіли замість тексту (`400` + `fieldErrors`), точка Б = точці А та дата повернення раніше за
> виїзд (`400` + `fieldErrors`), спроба підмінити `id` через `PATCH` (`id` ігнорується схемою Zod і
> лишається незмінним), повторне видалення вже видаленого запису (`404`).
