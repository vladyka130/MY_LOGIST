# DESIGN.md — дизайн-токени My-LOGIST

Єдине джерело дизайн-токенів інтерфейсу. Значення визначені зі скріншотів прототипу
у [docs/design/](design/) та звірені з чинним кодом (світла B2B-тема **Warm Stone & Deep Sage**).
У коді значення задаються тільки через CSS-змінні з [src/app/globals.css](../src/app/globals.css)
(секція `:root`) — прямі HEX-значення в новому коді заборонені (AGENTS.md §10).

## 1. Кольори

| Токен | CSS-змінна | Значення | Де використовується |
| :--- | :--- | :--- | :--- |
| Фон сторінки | `--color-bg` | `#E3DDD3` | `body` |
| Поверхня базова | `--color-surface-base` | `#ECE6DC` | `elev-base`, футер модалки |
| Поверхня pill-панелей | `--color-surface-pill` | `#F1ECE3` | `elev-pill-bar` |
| Поверхня карток | `--color-surface-raised` | `#F2EDE4` | `elev-raised` |
| Поверхня світла | `--color-surface-soft` | `#FAF7F2` | підкладки в `globals.css` |
| Текст основний | `--color-text` | `#262522` | заголовки, значення, `body` |
| Текст вторинний | `--color-text-muted` | `#5C5850` | підписи, хелпери |
| Текст приглушений | `--color-text-faint` | `#7A7469` | плейсхолдери, підказки, hint KPI |
| Акцент (Deep Sage) | `--color-accent` | `#355C56` | іконки, активні чипи, Badge success/f3 |
| Акцент глибокий | `--color-accent-deep` | `#2E4F49` | текст Badge success/f3, Toast success |
| Небезпека | `--color-danger` | `#A85244` | іконка ErrorState |
| Небезпека глибока | `--color-danger-deep` | `#8A4233` | текст помилки полів, Badge danger |
| Небезпека м'яка | `--color-danger-soft` | `#9C5246` | повідомлення помилок Input/Select, Toast error |
| Попередження (amber) | `--color-warning` | `#C99B63` | Badge warning/f2, смуги витрат |
| Amber глибокий | `--color-warning-strong` | `#8C6230` | Toast warning |
| Amber текст | `--color-warning-text` | `#7A5220` | текст Badge warning |
| Amber темний | `--color-warning-deep` | `#7D5628` | текст Badge f2, тон дебіторки |
| Інфо (slate blue) | `--color-info` | `#4A6B82` | Badge f1 |
| Інфо глибокий | `--color-info-deep` | `#355266` | текст Badge f1 |
| Фон Badge за замовч. / втоплені поля | `--color-surface-inset` | `#E5DFD4` | Badge default, `elev-inset` |
| Фон Badge danger | `--color-badge-danger-bg` | `#A67562` | Badge danger |
| Фон Badge архів | `--color-badge-archived-bg` | `#DDD6C9` | Badge archived |
| Межа | `--color-border` | `#DFD8CC` | роздільники таблиць, футер модалки, Skeleton pill |
| Межа м'яка | `--color-border-soft` | `#D6CFC2` | Skeleton line/block |

### 1.1 Похідні відтінки (стани, кнопки, поля, сайдбар)

| CSS-змінна | Значення | Де використовується |
| :--- | :--- | :--- |
| `--color-surface-modal` | `#F4EFE7` | `elev-modal`, фокус `ui-field` |
| `--color-surface-secondary` | `#F3EEE6` | `ui-btn-secondary` |
| `--color-surface-secondary-hover` | `#F7F3EB` | `ui-btn-secondary:hover` |
| `--color-field-bg` | `#E7E1D6` | `ui-field` |
| `--color-field-hover` | `#EBE5DB` | `ui-field:hover` |
| `--color-danger-field-bg` | `#ECE2DE` | `ui-field-error` |
| `--color-danger-field-border` | `#A86458` | `ui-field-error` |
| `--color-accent-btn-top` | `#436860` | градієнт `ui-btn-primary` |
| `--color-accent-btn-top-hover` | `#4A7269` | `ui-btn-primary:hover` |
| `--color-accent-btn-bottom-hover` | `#345952` | `ui-btn-primary:hover` |
| `--color-accent-btn-pressed` | `#2A4742` | `ui-btn-primary:active`, `ui-btn-pressed` |
| `--color-danger-btn-top` | `#B27866` | градієнт `ui-btn-danger` |
| `--color-danger-btn-bottom` | `#965E4D` | градієнт `ui-btn-danger` |
| `--color-danger-btn-top-hover` | `#BC8270` | `ui-btn-danger:hover` |
| `--color-danger-btn-bottom-hover` | `#A16755` | `ui-btn-danger:hover` |
| `--color-sidebar-start` | `#474942` | градієнт `elev-sidebar` |
| `--color-sidebar-end` | `#3C3E38` | градієнт `elev-sidebar` |
| `--color-sidebar-active-start` | `#8B9283` | `nav-btn-active` |
| `--color-sidebar-active-end` | `#747B6D` | `nav-btn-active` |
| `--color-sidebar-active-start-hover` | `#919889` | `nav-btn-active:hover` |
| `--color-sidebar-active-end-hover` | `#798072` | `nav-btn-active:hover` |
| `--color-sidebar-text` | `#D8D2C5` | `nav-btn-idle` |

Додаткові кольори графіків (смуги витрат дашборду, тільки сторінки): `#3B5E58`, `#A67562`,
`#C99B63`, `#4A6B82`, `#8A4233`, `#8C6230`, `#7A7469`, `#5C5850`, `#9A948A`.

## 2. Типографіка

* **Шрифт:** системний стек Tailwind (`ui-sans-serif, system-ui, …`) — зовнішні шрифти не
  підключаються. Якщо в системі встановлено **Inter**, браузер використовує його; у `body`
  увімкнено OpenType-фічі `cv02`, `cv03`, `cv04`, `cv11` (дизайн Inter).
* **Розміри:** `text-xs` 12px (підписи, таблиці), `text-sm` 14px (основний текст, таблиці),
  `text-base` 16px (заголовки секцій, модалки), `text-lg` 18px (заголовки порожніх станів),
  `text-xl` 20px (KPI-значення, `<h1>` екранів), `text-2xl` 24px (числа KPI з іконкою).
* **Вага:** заголовки — `font-bold` (700), акценти — `font-semibold` (600), текст — `font-medium` (500).
* **Числа:** суми, тоннаж, пробіги, дати — `tabular-nums` (моноширинні цифри).
* **Іконки:** `lucide-react`, 14–18px у кнопках/підписах, 28px у порожніх станах.

## 3. Радіуси заокруглення

Змінні визначені у `:root` ([src/app/globals.css](../src/app/globals.css)); у розмітці
використовуються відповідні класи Tailwind із тими самими значеннями.

| Токен | CSS-змінна | Значення | Де |
| :--- | :--- | :--- | :--- |
| Pill | `--radius-pill` | `9999px` | кнопки, чипи, поля пошуку, пігулки фільтрів (`rounded-full`) |
| Картка | `--radius-card` | `1rem` | картки (`rounded-2xl`), контейнер іконки станів |
| Плитка | `--radius-tile` | `0.75rem` | ряди всередині карток, кнопки `rounded`, Skeleton block (`rounded-xl`) |
| Малий | `--radius-sm` | `0.5rem` | Skeleton line, дрібні елементи (`rounded-lg`) |

## 4. Відступи (сходинки Tailwind)

* `gap-3` 12px / `gap-4` 16px / `gap-5` 20px — сітки KPI і секцій;
* `p-4` 16px, `p-5` 20px — падінги карток і таблиць; `p-8`/`p-10` — порожні стани;
* `space-y-2.5` 10px, `space-y-3.5` 14px, `space-y-5` 20px — вертикальні ритми;
* кнопки: `sm` px-3.5/py-1.5, `md` px-4/py-2, `lg` px-5/py-2.5.

## 5. Тіні (система «м'якої висоти», без жорстких рамок)

Задані класами у `globals.css`: `elev-base` (плоский шар), `elev-pill-bar` (панелі фільтрів),
`elev-raised` (картки та форми), `elev-inset` (втоплені поля). Багатошарові тіні у відтінках
`rgba(112, 102, 86, …)` / `rgba(110, 100, 84, …)` з розмиттям 10–22px.

## 6. Правила застосування

1. Нові кольори й розміри **не вигадувати** — тільки токени з цього файлу.
2. У компонентах `src/components/ui/` значення беруться з CSS-змінних
   (`text-[var(--color-text)]`); у сторінках зміни — лише через узгодження.
3. Макети екранів — у [docs/design/](design/); після зміни інтерфейсу скріншоти оновлюються.
