import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  KpiCardSkeleton,
  Modal,
  Select,
  Skeleton,
  TableRowsSkeleton,
  ToastItem,
} from "@/components/ui";
import {
  formatNumberSpaces,
  formatPlainUah,
  formatSignedUah,
  isoToUaDate,
} from "@/lib/formatters";

describe("T01: Базові UI-примітиви My-LOGIST", () => {
  it("Button коректно відображає звичайний стан та блокується при isLoading", () => {
    const normalHtml = renderToStaticMarkup(
      <Button variant="primary">Зберегти рейс</Button>
    );
    expect(normalHtml).toContain("Зберегти рейс");
    expect(normalHtml).toContain("ui-btn-primary");
    expect(normalHtml).not.toContain('disabled=""');

    const loadingHtml = renderToStaticMarkup(
      <Button variant="primary" isLoading loadingText="Збереження...">
        Зберегти рейс
      </Button>
    );
    expect(loadingHtml).toContain('disabled=""');
    expect(loadingHtml).toContain('aria-busy="true"');
    expect(loadingHtml).toContain("Збереження...");
  });

  it("Input підтримує label, tabular-nums та українське повідомлення про помилку валідації", () => {
    const errorHtml = renderToStaticMarkup(
      <Input
        id="distance-km"
        label="Пробіг із вантажем"
        required
        tabular
        defaultValue="-540"
        error="Кілометраж має бути більшим за 0"
      />
    );
    expect(errorHtml).toContain("Пробіг із вантажем");
    expect(errorHtml).toContain("tabular-nums");
    expect(errorHtml).toContain("ui-field-error");
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain("Кілометраж має бути більшим за 0");
  });

  it("Select рендерить список опцій форм оплати Ф1/Ф2/Ф3 та слот швидкої дії", () => {
    const html = renderToStaticMarkup(
      <Select
        label="Форма оплати"
        defaultValue="F2"
        actionSlot={<span>+ Швидко додати</span>}
        options={[
          { value: "F1", label: "Ф1 (ПДВ 20%)" },
          { value: "F2", label: "Ф2 (ФОП 5%)" },
          { value: "F3", label: "Ф3 (Готівка 0%)" },
        ]}
      />
    );
    expect(html).toContain("Форма оплати");
    expect(html).toContain("Ф1 (ПДВ 20%)");
    expect(html).toContain("Ф2 (ФОП 5%)");
    expect(html).toContain("Ф3 (Готівка 0%)");
    expect(html).toContain("+ Швидко додати");
  });

  it("Badge підтримує семантичні варіанти Ф1/Ф2/Ф3, статуси та архів", () => {
    const f1Html = renderToStaticMarkup(<Badge variant="f1">Ф1</Badge>);
    const paidHtml = renderToStaticMarkup(
      <Badge variant="success" dot>
        Оплачено
      </Badge>
    );
    const archivedHtml = renderToStaticMarkup(
      <Badge variant="archived">В архіві</Badge>
    );

    expect(f1Html).toContain("Ф1");
    expect(paidHtml).toContain("Оплачено");
    expect(archivedHtml).toContain("В архіві");
  });

  it("Modal не рендериться при isOpen=false та показує діалог при isOpen=true", () => {
    const closedHtml = renderToStaticMarkup(
      <Modal isOpen={false} onClose={() => {}} title="Прихована модалка">
        <p>Контент</p>
      </Modal>
    );
    expect(closedHtml).toBe("");

    const openHtml = renderToStaticMarkup(
      <Modal
        isOpen={true}
        onClose={() => {}}
        title="Додати новий рейс"
        subtitle="Розрахунок прибутку"
      >
        <p>Тіло форми</p>
      </Modal>
    );
    expect(openHtml).toContain('role="dialog"');
    expect(openHtml).toContain("Додати новий рейс");
    expect(openHtml).toContain("Тіло форми");
  });

  it("ToastItem відображає українські префікси для success, warning та error", () => {
    const successToast = renderToStaticMarkup(
      <ToastItem message="Рейс збережено" variant="success" />
    );
    const errorToast = renderToStaticMarkup(
      <ToastItem message="Немає зв’язку з БД" variant="error" />
    );

    expect(successToast).toContain("Успішно:");
    expect(successToast).toContain("Рейс збережено");
    expect(errorToast).toContain("Помилка:");
    expect(errorToast).toContain("Немає зв’язку з БД");
  });

  it("Skeleton та EmptyState коректно рендерять стани Loading і Empty", () => {
    const skelHtml = renderToStaticMarkup(
      <div>
        <Skeleton variant="pill" className="h-4 w-24" />
        <KpiCardSkeleton />
        <TableRowsSkeleton rows={3} />
      </div>
    );
    expect(skelHtml).toContain("animate-stone-pulse");
    expect(skelHtml).toContain('aria-busy="true"');

    const emptyHtml = renderToStaticMarkup(
      <EmptyState
        title="За обраними фільтрами записів не знайдено"
        description="Спробуйте скинути фільтри"
        actionLabel="Скинути фільтри"
        onAction={() => {}}
      />
    );
    expect(emptyHtml).toContain("За обраними фільтрами записів не знайдено");
    expect(emptyHtml).toContain("Скинути фільтри");
  });
});

describe("T01: Форматери сум і дат (src/lib/formatters.ts)", () => {
  it("коректно форматує додатні, нульові та від’ємні суми для збиткових рейсів", () => {
    expect(formatNumberSpaces(24680)).toBe("24 680");
    expect(formatPlainUah(548200)).toBe("548 200 ₴");
    expect(formatSignedUah(22090)).toBe("+22 090 ₴");
    expect(formatSignedUah(-7500)).toBe("−7 500 ₴");
    expect(formatSignedUah(0)).toBe("0 ₴");
    expect(isoToUaDate("2026-12-07")).toBe("07.12.2026");
  });
});
