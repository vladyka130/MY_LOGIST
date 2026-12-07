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

