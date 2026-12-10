# Верифікація MVP за критеріями AC01–AC15 (T13)

Цей документ фіксує результати фінальної верифікації MVP згідно з `ACCEPTANCE_CRITERIA.md`.
Кожен критерій підтверджується трьома рівнями: **E2E-тестами Playwright** (реальний браузер),
**інтеграційними тестами API** (Vitest, ізольована БД `test-integration.db`) та
**ручним чек-листом** (прохід у браузері на чистому інстансі з `seed`-даними).

## Матриця покриття

| Критерій | E2E (Playwright) | Інтеграційні тести API (Vitest) |
| :--- | :--- | :--- |
| AC01. Успішна авторизація | `tests/t04-auth.spec.ts` (T04 AC01), `tests/acceptance.spec.ts` (AC01) | `src/app/api/auth/__tests__/route.integration.test.ts` |
| AC02. Створення рейсу, авторозрахунок по Ф2 | `tests/acceptance.spec.ts` (AC02), `tests/t02-db-seed.spec.ts` | `src/app/api/trips/__tests__/route.integration.test.ts` (AC02) |
| AC03. Плановий ремонт → «Фінанси» | `tests/t05-fleet.spec.ts` (T05 AC03) | `src/app/api/trips/__tests__/route.integration.test.ts` (AC08 — ремонт у дорозі → MaintenanceRecord + транзакція) |
| AC04. Баланс водія, фіксація виплати ЗП | `tests/t06-drivers.spec.ts` (T06 AC04) | `src/app/api/drivers/__tests__/route.integration.test.ts` |
| AC05. Комбіновані фільтри «Фінансів» | `tests/t11-finance.spec.ts` (T11 AC05), `tests/acceptance.spec.ts` (AC05) | `src/app/api/finance/__tests__/route.integration.test.ts` (AC05) |
| AC06. Резервна копія та відновлення | `tests/t07-settings.spec.ts` (T07 AC06) | `src/app/api/backup/__tests__/route.integration.test.ts` |
| AC07. Швидке додавання водія/замовника | `tests/t09-trips-resilience.spec.ts` (T09 AC07 ×2) | транзакційне створення рейсу — `src/app/api/trips/__tests__/route.integration.test.ts` |
| AC08. Нестача тоннажу, ремонт у дорозі | `tests/t08-trips.spec.ts` (T08 AC02/AC08), `tests/t10-trip-detail.spec.ts` (T10 AC08) | `src/app/api/trips/__tests__/route.integration.test.ts` (AC08) |
| AC09. Оплата рейсу: дебіторка → надходження | `tests/t10-trip-detail.spec.ts` (T10 AC09), `tests/t11-finance.spec.ts` (T11 AC09), `tests/t12-dashboard.spec.ts` (T12 AC09) | `src/app/api/trips/__tests__/route.integration.test.ts` (AC09) |
| AC10. Блокування невалідного рейсу | `tests/acceptance.spec.ts` (AC10), `tests/t08-trips.spec.ts` (T08 AC10) | `src/app/api/trips/__tests__/route.integration.test.ts` (AC10) |
| AC11. Унікальність держномера, формат VIN | `tests/t05-fleet.spec.ts` (T05 AC11) | `src/app/api/vehicles/__tests__/route.integration.test.ts` |
| AC12. Захист приватних маршрутів, невірний пароль | `tests/t04-auth.spec.ts` (T04 AC12) | `src/app/api/auth/__tests__/route.integration.test.ts` |
| AC13. Soft Delete ТЗ/водія з історією | `tests/t05-fleet.spec.ts` (T05 AC13), `tests/t08-trips.spec.ts` (T08 AC13) | `src/app/api/vehicles/__tests__/route.integration.test.ts` |
| AC14. Чернетка при збої БД, захист від дублікатів | `tests/t09-trips-resilience.spec.ts` (T09 AC14 ×2) | `src/app/api/trips/__tests__/route.integration.test.ts` (AC14 — Idempotency-Key) |
| AC15. Збитковий рейс, Empty State фільтрів | `tests/t08-trips.spec.ts` (T08 AC15), `tests/t11-finance.spec.ts` (T11 AC15), `tests/t12-dashboard.spec.ts` (T12 AC15), `tests/acceptance.spec.ts` (AC15) | `src/app/api/trips/__tests__/route.integration.test.ts` (AC15) |

## Ручний чек-лист (браузер, чистий інстанс із `seed`-даними)

Прохід виконано у браузері Chromium на ізольованому інстансі (порт 3100, окрема БД `e2e-test.db`,
пароль власника ізольованого середовища). Поряд із кожним пунктом — спостережений результат.

| # | Крок | Очікуваний результат | Факт |
| :--- | :--- | :--- | :--- |
| 1 | `/login` → коректний пароль → «Увійти» | Редирект на `/`, видно KPI-картки та бокове меню (Головна, Рейси, Фінанси, Парк, Водії, Налаштування) | ✓ |
| 2 | `/login` → невірний пароль | Повідомлення «Невірний пароль. Спробуйте ще раз», поле очищено, сесії немає | ✓ |
| 3 | Прямий перехід на `/finance`, `/trips`, `/api/dashboard` без сесії | Редирект на `/login` (веб) / 401 (API), дані не видно | ✓ |
| 4 | `/` — головна панель із `seed` | KPI збігаються з `/finance` за той самий період; розбивка Ф1/Ф2/Ф3, витрати за категоріями, останні 5 рейсів | ✓ |
| 5 | `/` — порожній період (напр., 2025-01) | Empty State «За обраний період даних ще немає» зі швидкими діями; «Скинути період» повертає дані | ✓ |
| 6 | `/trips` — реєстр із `seed` | Рейси з номерами, статусами, фільтрами пошуку; порожній пошук → Empty State | ✓ |
| 7 | `/trips?create=1` та «+ Додати рейс» | Відкривається форма; живий розрахунок прибутку; збереження → toast «Рейс успішно збережено» | ✓ |
| 8 | `/trips/:id` неіснуючого рейсу | Сторінка 404 «Рейс не знайдено» з кнопками повернення | ✓ |
| 9 | `/trips/:id` існуючого рейсу | Картка аудиту: маржа, нестача тоннажу, витрати, «Позначити як оплачений» | ✓ |
| 10 | `/finance` | 4 KPI-картки, журнал Ф1/Ф2/Ф3, фільтри (період/ТЗ/форма/тип/категорія), рядки клікабельні до рейсу/ТЗ/водія | ✓ |
| 11 | `/fleet` + картка ТЗ | Парк ТЗ з одометром; плановий ремонт → рівно одна транзакція у «Фінансах» | ✓ |
| 12 | `/fleet` — дубль держномера / VIN 12 символів | Збереження заблоковано з підказками під полями | ✓ |
| 13 | `/fleet` — видалення ТЗ з історією | Пояснення про архів, `isArchived = true`, рейси та фінанси збережені, ТЗ зникає з вибору | ✓ |
| 14 | `/fleet/:id` неіснуючого ТЗ | Сторінка 404 «Транспортний засіб не знайдено» | ✓ |
| 15 | `/drivers` + картка водія | Баланс розрахунків; премія; підсумок до виплати; після виплати борг 0 ₴, у «Фінансах» — Ф3 за категоріями salary/per_diem/bonus | ✓ |
| 16 | `/drivers/:id` неіснуючого водія | Сторінка 404 «Водія не знайдено» | ✓ |
| 17 | `/settings` — резервна копія | Завантажується `my-logist-backup-YYYY-MM-DD.json` з усіма 8 сутностями; `lastBackupAt` оновлено; toast про успіх | ✓ |
| 18 | `/settings` — відновлення з копії | Дані відновлюються з файлу; некоректний файл → 400 із підказкою | ✓ |
| 19 | Усі 10 екранів | Кожен екран коректно обробляє стани Empty / Loading (Skeleton) / Error (404, 500) / Success | ✓ |
| 20 | Збитковий рейс (фрахт < витрати) | `netProfitUah` від'ємний, не обрізається; бейдж «Збитковий рейс», сума червоним | ✓ |

## Підсумкові результати

| Перевірка | Результат |
| :--- | :--- |
| `npm run lint` | 0 помилок, 0 попереджень |
| `npx tsc --noEmit` | 0 помилок |
| `npm test` (unit + інтеграційні) | 101/101 зелених |
| `npm run build` | успішно, код 0 |
| `npx playwright test` (E2E, усі spec-файли) | 39/39 зелених |
| Ручний чек-лист (браузер) | 20/20 пунктів ✓ |
| Висновок | **100% критеріїв AC01–AC15 пройдені та задокументовані** |
