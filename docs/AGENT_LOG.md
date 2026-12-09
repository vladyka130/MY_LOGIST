# Журнал роботи з агентом

## Задача №1: Ініціалізація проєкту, базова конфігурація та первинний UI. 
- Промпт: Виконай задачу №1 з docs/TASKS.md.
Перед початком прочитай docs/DATA_MODEL.md і критерії
для цієї задачі в docs/ACCEPTANCE_CRITERIA.md. Після виконання запусти npm run build і покажи які критерії приймання виконані.
- План агента: Обсяг реалізації T01 після погодження:
Каркас Next.js (App Router) + TypeScript (strict: true) + Tailwind CSS із дизайн-токенами обраної палітри , ініціалізація Prisma (sqlite), Zod, lucide-react та Vitest.
Структура src/app, src/components/ui, src/lib, src/types та чистий .gitignore (щоб не зачепити ваші локальні референс-файли й PDF у корені).
8 базових UI-примітивів у src/components/ui: Button, Input, Select, Modal, Badge, Toast, Skeleton, EmptyState із підтримкою всіх 4 станів UI (Success, Loading, Empty, Error) і tabular-nums. Виконати фінальну ревізію Git та коміт T01.
- Що я змінив у плані і чому: поки зміни вносились у елементи UI.
- Скільки разів відкочував зміни (Esc Esc): не відкочував
- Чи виконані критерії приймання: Критерії приймання T01 — виконані.
Застосунок запускається локально без помилок - dev-сервер працює, GET / → HTTP 200, у логах помилок немає.
Працюють npm run dev, build, lint, test.  lint — 0, tsc — 0, test — 8/8, build — успішний (після цього змінювалися лише docs/)
UI-компоненти коректно типізовані. tsc --noEmit проходить; any, @ts-ignore, eslint-disable не знайдено.
8 базових примітивів -  Button, Input, Select, Modal, Badge, Toast, Skeleton, EmptyState

## Задача №2:
У Antigravity налаштування MCP (~/.gemini/config/mcp_config.json) зберігаються глобально на комп’ютері, а не всередині проєкту.  У корінь проєкту  додано  стандартний .mcp.json (без жодних ключів і паролів — там лише url із project_ref).

Підключення до Supabase MCP працює коректно (проєкт wsmwhvhcidbcjjexrewi із .mcp.json), SQL-міграцію за DATA_MODEL.md успішно застосовано. Застосовано міграцію init_my_logist_schema.Налаштовано зовнішні ключі. Увімкнено Row-Level Security. list_tables: усі 8 таблиць присутні в public, містять очікувані колонки, PK, FK та rls_enabled: true. 

Результати перевірки playwright
npx playwright test --reporter=list — 4 passed (4.7s) (усі 4 тести зелені).
npm run lint — без помилок.
npx tsc --noEmit — без помилок.
npm test (Vitest) — 8 passed.

Оновлення (база даних, тести) AGENTS.md

ЗРОБИЛЕНО T02 та  протестовано. 