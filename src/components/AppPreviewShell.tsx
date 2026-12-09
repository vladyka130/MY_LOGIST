"use client";

import React, { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Calendar,
  Check,
  Clock,
  Coins,
  Download,
  Home,
  LogOut,
  Map,
  Menu,
  Receipt,
  Search,
  Settings,
  TrendingUp,
  Truck,
  Users,
} from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  KpiCardSkeleton,
  Modal,
  Select,
  TableRowsSkeleton,
  useToast,
  type BadgeVariant,
} from "@/components/ui";
import {
  formatNumberSpaces,
  formatPlainUah,
  formatSignedUah,
  isoToUaDate,
} from "@/lib/formatters";
import type { DateRangeFilter } from "@/types/ui";

type PaymentFormCode = "F1" | "F2" | "F3";
type TripPaymentStatus = "paid" | "pending";
type SidebarTabKey =
  | "home"
  | "trips"
  | "finance"
  | "fleet"
  | "drivers"
  | "expenses"
  | "settings";
type PreviewStateMode = "app" | "loading" | "empty" | "primitives";
type TripFilterKey = "ALL" | "F1" | "F2" | "F3" | "PENDING" | "ALERT";
type HomeTripFilterKey = "ALL" | "PAID" | "PENDING" | "IN_TRIP";
type ExpenseCategory = "ПММ" | "Ремонт / ТО" | "Стоянка / Інше";

interface DemoTripItem {
  id: string;
  isoDate: string;
  route: string;
  client: string;
  truck: string;
  driver: string;
  kmTotal: number;
  kmLabel: string;
  wLoad: number;
  wUnload: number;
  freight: number;
  form: PaymentFormCode;
  status: TripPaymentStatus;
  inProgress?: boolean;
  profit: number;
}

interface DemoExpenseItem {
  id: string;
  isoDate: string;
  category: ExpenseCategory;
  description: string;
  truck: string;
  form: PaymentFormCode;
  amount: number;
}

const INITIAL_TRIPS: DemoTripItem[] = [
  {
    id: "TR-2026-0146",
    isoDate: "2026-12-07",
    route: "Київ → Одеса",
    client: "ТОВ «АгроЛогістик-Південь»",
    truck: "DAF XF 105 • AA 4821 KO",
    driver: "Коваленко Сергій",
    kmTotal: 520,
    kmLabel: "485 + 35 км",
    wLoad: 22.0,
    wUnload: 22.0,
    freight: 48000,
    form: "F1",
    status: "paid",
    inProgress: true,
    profit: 14620,
  },
  {
    id: "TR-2026-0145",
    isoDate: "2026-12-05",
    route: "Вінниця → Чорноморськ",
    client: "ПП «ЗахідТранс»",
    truck: "MAN TGX • AA 7710 KM",
    driver: "Мельник Андрій",
    kmTotal: 500,
    kmLabel: "440 + 60 км",
    wLoad: 22.5,
    wUnload: 21.7,
    freight: 52000,
    form: "F2",
    status: "pending",
    profit: 19340,
  },
  {
    id: "TR-2026-0144",
    isoDate: "2026-12-04",
    route: "Дніпро → Львів",
    client: "ТОВ «Дніпро-Агро»",
    truck: "Volvo FH 13 • AA 3309 CB",
    driver: "Бондаренко Ігор",
    kmTotal: 1010,
    kmLabel: "930 + 80 км",
    wLoad: 21.4,
    wUnload: 21.4,
    freight: 74500,
    form: "F1",
    status: "pending",
    inProgress: true,
    profit: 22090,
  },
  {
    id: "TR-2026-0143",
    isoDate: "2026-12-02",
    route: "Полтава → Миколаїв",
    client: "ФОП Савченко",
    truck: "Scania R450 • AA 8820 HT",
    driver: "Ткаченко Олег",
    kmTotal: 555,
    kmLabel: "510 + 45 км",
    wLoad: 23.0,
    wUnload: 23.0,
    freight: 36000,
    form: "F3",
    status: "paid",
    profit: -7500,
  },
  {
    id: "TR-2026-0142",
    isoDate: "2026-12-01",
    route: "Черкаси → Тернопіль",
    client: "ТОВ «АгроЛогістик-Південь»",
    truck: "DAF XF 105 • AA 4821 KO",
    driver: "Коваленко Сергій",
    kmTotal: 610,
    kmLabel: "590 + 20 км",
    wLoad: 20.5,
    wUnload: 20.5,
    freight: 49000,
    form: "F3",
    status: "paid",
    profit: 21150,
  },
];

const INITIAL_EXPENSES: DemoExpenseItem[] = [
  {
    id: "EXP-1",
    isoDate: "2026-12-07",
    category: "ПММ",
    description: "Дизель WOG (420 л • паливна картка)",
    truck: "DAF XF 105 • AA 4821 KO",
    form: "F1",
    amount: 22680,
  },
  {
    id: "EXP-2",
    isoDate: "2026-12-04",
    category: "ПММ",
    description: "Дизель OKKO (510 л • рейс Дніпро → Львів)",
    truck: "Volvo FH 13 • AA 3309 CB",
    form: "F1",
    amount: 27540,
  },
  {
    id: "EXP-3",
    isoDate: "2026-12-03",
    category: "Стоянка / Інше",
    description: "Охоронна стоянка + зважування ТТН",
    truck: "MAN TGX • AA 7710 KM",
    form: "F3",
    amount: 1450,
  },
  {
    id: "EXP-4",
    isoDate: "2026-12-02",
    category: "Ремонт / ТО",
    description: "Заміна ступиці та колодок у дорозі",
    truck: "Scania R450 • AA 8820 HT",
    form: "F3",
    amount: 14800,
  },
  {
    id: "EXP-5",
    isoDate: "2026-12-01",
    category: "Ремонт / ТО",
    description: "Планове ТО (моторне мастило, фільтри)",
    truck: "DAF XF 105 • AA 4821 KO",
    form: "F2",
    amount: 9600,
  },
];

const TAB_HEADERS: Record<
  SidebarTabKey,
  { title: string; subtitle: string }
> = {
  home: {
    title: "Головна панель власника",
    subtitle:
      "Зведений аудит рейсів, форм оплати Ф1 • Ф2 • Ф3 та дебіторки за обраний період",
  },
  trips: {
    title: "Модуль «Рейси»",
    subtitle:
      "Реєстр вантажних перевезень, контроль тоннажу, маршрутів та додавання нових рейсів",
  },
  finance: {
    title: "Модуль «Фінанси»",
    subtitle:
      "Зведений фінансовий журнал доходів і витрат у розрізі Ф1 / Ф2 / Ф3 (реалізується в T11)",
  },
  fleet: {
    title: "Модуль «Парк»",
    subtitle:
      "База тягачів і причепів, VIN, одометри, норми ПММ та ремонти (реалізується в T05)",
  },
  drivers: {
    title: "Модуль «Водії»",
    subtitle:
      "База водіїв, схеми нарахування ЗП, добові, премії та виплати (реалізується в T06)",
  },
  expenses: {
    title: "Модуль «Витрати»",
    subtitle:
      "Облік операційних витрат автопарку (ПММ, ремонти, ТО, стоянки) з автосинхронізацією у фінанси",
  },
  settings: {
    title: "Налаштування системи",
    subtitle:
      "Податкові ставки Ф1/Ф2/Ф3, довідник замовників, пароль та локальний Backup БД (реалізується в T07)",
  },
};

function paymentFormBadgeVariant(form: PaymentFormCode): BadgeVariant {
  if (form === "F1") return "f1";
  if (form === "F2") return "f2";
  return "f3";
}

function paymentFormLabel(form: PaymentFormCode): string {
  if (form === "F1") return "Ф1";
  if (form === "F2") return "Ф2";
  return "Ф3";
}

export function AppPreviewShell() {
  const router = useRouter();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<SidebarTabKey>("home");
  const [previewMode, setPreviewMode] = useState<PreviewStateMode>("app");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [dateRange, setDateRange] = useState<DateRangeFilter>({
    from: "2026-12-01",
    to: "2026-12-31",
  });
  const dateFrom = dateRange.from;
  const dateTo = dateRange.to;
  const setDateFrom = (from: string) =>
    setDateRange((prev) => ({ ...prev, from }));
  const setDateTo = (to: string) =>
    setDateRange((prev) => ({ ...prev, to }));
  const [searchQuery, setSearchQuery] = useState("");

  const [trips, setTrips] = useState<DemoTripItem[]>(INITIAL_TRIPS);
  const [expenses, setExpenses] = useState<DemoExpenseItem[]>(INITIAL_EXPENSES);

  const [tripFilter, setTripFilter] = useState<TripFilterKey>("ALL");
  const [homeTripFilter, setHomeTripFilter] =
    useState<HomeTripFilterKey>("ALL");
  const [homeDriverFilter, setHomeDriverFilter] = useState<string>("ALL");
  const [homeTruckFilter, setHomeTruckFilter] = useState<string>("ALL");
  const [expenseFilter, setExpenseFilter] = useState<"ALL" | ExpenseCategory>(
    "ALL"
  );
  const [backupLabel, setBackupLabel] = useState(
    "Останній бекап: сьогодні, 14:20"
  );

  // Стан модалки створення рейсу
  const [tripModalOpen, setTripModalOpen] = useState(false);
  const [tripDate, setTripDate] = useState("2026-12-07");
  const [tripOrigin, setTripOrigin] = useState("Київ");
  const [tripDestination, setTripDestination] = useState("Львів");
  const [tripKm, setTripKm] = useState("540");
  const [tripFreight, setTripFreight] = useState("48000");
  const [tripForm, setTripForm] = useState<PaymentFormCode>("F2");
  const [tripFormError, setTripFormError] = useState<string | null>(null);

  // Стан модалки додавання витрати
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expDate, setExpDate] = useState("2026-12-07");
  const [expCategory, setExpCategory] = useState<ExpenseCategory>("ПММ");
  const [expTruck, setExpTruck] = useState("DAF XF 105 • AA 4821 KO");
  const [expForm, setExpForm] = useState<PaymentFormCode>("F3");
  const [expAmount, setExpAmount] = useState("4200");
  const [expDesc, setExpDesc] = useState(
    "Заправка дизель OKKO (80 л) у рейсі"
  );
  const [expError, setExpError] = useState<string | null>(null);

  const periodTrips = useMemo(() => {
    return trips.filter((t) => {
      if (dateFrom && t.isoDate < dateFrom) return false;
      if (dateTo && t.isoDate > dateTo) return false;
      return true;
    });
  }, [trips, dateFrom, dateTo]);

  const periodExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (dateFrom && e.isoDate < dateFrom) return false;
      if (dateTo && e.isoDate > dateTo) return false;
      return true;
    });
  }, [expenses, dateFrom, dateTo]);

  const driverOptions = useMemo(
    () => Array.from(new Set(trips.map((t) => t.driver))).sort(),
    [trips]
  );

  const truckOptions = useMemo(
    () => Array.from(new Set(trips.map((t) => t.truck))).sort(),
    [trips]
  );

  const homeTrips = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return periodTrips;
    return periodTrips.filter((t) =>
      `${t.id} ${t.route} ${t.client} ${t.truck} ${t.driver}`
        .toLowerCase()
        .includes(q)
    );
  }, [periodTrips, searchQuery]);

  const filteredHomeTrips = useMemo(() => {
    return homeTrips.filter((t) => {
      if (homeTripFilter === "PAID" && t.status !== "paid") return false;
      if (homeTripFilter === "PENDING" && t.status !== "pending") return false;
      if (homeTripFilter === "IN_TRIP" && !t.inProgress) return false;
      if (homeDriverFilter !== "ALL" && t.driver !== homeDriverFilter) {
        return false;
      }
      if (homeTruckFilter !== "ALL" && t.truck !== homeTruckFilter) {
        return false;
      }
      return true;
    });
  }, [homeTrips, homeTripFilter, homeDriverFilter, homeTruckFilter]);

  const filteredRegistryTrips = useMemo(() => {
    return homeTrips.filter((t) => {
      if (tripFilter === "F1" && t.form !== "F1") return false;
      if (tripFilter === "F2" && t.form !== "F2") return false;
      if (tripFilter === "F3" && t.form !== "F3") return false;
      if (tripFilter === "PENDING" && t.status !== "pending") return false;
      if (
        tripFilter === "ALERT" &&
        !(t.profit < 0 || t.wUnload < t.wLoad)
      ) {
        return false;
      }
      return true;
    });
  }, [homeTrips, tripFilter]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodExpenses.filter((e) => {
      if (expenseFilter !== "ALL" && e.category !== expenseFilter) return false;
      if (
        q &&
        !`${e.category} ${e.description} ${e.truck}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [periodExpenses, expenseFilter, searchQuery]);

  const kpiStats = useMemo(() => {
    const totalKm = periodTrips.reduce((sum, t) => sum + t.kmTotal, 0);
    const paidSum = periodTrips
      .filter((t) => t.status === "paid")
      .reduce((sum, t) => sum + t.freight, 0);
    const pendingList = periodTrips.filter((t) => t.status === "pending");
    const pendingSum = pendingList.reduce((sum, t) => sum + t.freight, 0);
    const totalFreight = paidSum + pendingSum;
    const profitSum = periodTrips.reduce((sum, t) => sum + t.profit, 0);
    const marginPct =
      totalFreight > 0
        ? ((profitSum / totalFreight) * 100).toFixed(1).replace(".", ",")
        : "0,0";

    const byForm = (form: PaymentFormCode) => {
      const paid = periodTrips
        .filter((t) => t.form === form && t.status === "paid")
        .reduce((s, t) => s + t.freight, 0);
      const pending = periodTrips
        .filter((t) => t.form === form && t.status === "pending")
        .reduce((s, t) => s + t.freight, 0);
      return { paid, pending, total: paid + pending };
    };

    const expTotal = periodExpenses.reduce((s, e) => s + e.amount, 0);
    const expFuel = periodExpenses
      .filter((e) => e.category === "ПММ")
      .reduce((s, e) => s + e.amount, 0);
    const expRepair = periodExpenses
      .filter((e) => e.category === "Ремонт / ТО")
      .reduce((s, e) => s + e.amount, 0);
    const expOther = expTotal - expFuel - expRepair;

    return {
      totalKm,
      paidSum,
      pendingCount: pendingList.length,
      pendingSum,
      totalFreight,
      profitSum,
      marginPct,
      f1: byForm("F1"),
      f2: byForm("F2"),
      f3: byForm("F3"),
      expTotal,
      expFuel,
      expRepair,
      expOther,
    };
  }, [periodTrips, periodExpenses]);

  const modalPreviewCalc = useMemo(() => {
    const kmNum = Number(tripKm) || 0;
    const freightNum = Number(tripFreight) || 0;
    const rate = tripForm === "F1" ? 0.2 : tripForm === "F2" ? 0.05 : 0;
    const tax = Math.round(freightNum * rate);
    const estExpenses = Math.round(kmNum * 18 + freightNum * 0.15 + 1000);
    const net = freightNum - tax - estExpenses;
    return { kmNum, freightNum, tax, estExpenses, net };
  }, [tripKm, tripFreight, tripForm]);

  function handleSelectTab(tab: SidebarTabKey) {
    setActiveTab(tab);
    setPreviewMode("app");
    setMobileMenuOpen(false);
  }

  function handleMarkTripPaid(id: string) {
    setTrips((prev) =>
      prev.map((t) => (t.id === id ? { ...t, status: "paid" } : t))
    );
    showToast(
      `Рейс ${id} позначено як оплачений — сума перейшла у Фактичні надходження`,
      "success"
    );
  }

  function handleTriggerBackupPlaceholder() {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    setBackupLabel(`Останній бекап: щойно, ${hh}:${mm}`);
    showToast(
      "Заглушка Backup: експорт резервної копії БД буде підключено в T07",
      "success"
    );
  }

  function handleCreateTrip(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const originClean = tripOrigin.trim();
    const destClean = tripDestination.trim();
    if (
      !originClean ||
      !destClean ||
      modalPreviewCalc.kmNum <= 0 ||
      modalPreviewCalc.freightNum <= 0
    ) {
      setTripFormError(
        "Маршрут обов’язковий, а кілометраж і сума фрахту мають бути більшими за 0."
      );
      return;
    }

    const nextNum = 147 + (trips.length - INITIAL_TRIPS.length);
    const newTrip: DemoTripItem = {
      id: `TR-2026-0${nextNum}`,
      isoDate: tripDate || "2026-12-07",
      route: `${originClean} → ${destClean}`,
      client: "ТОВ «АгроЛогістик-Південь»",
      truck: "DAF XF 105 • AA 4821 KO",
      driver: "Коваленко Сергій",
      kmTotal: modalPreviewCalc.kmNum,
      kmLabel: `${modalPreviewCalc.kmNum} + 0 км`,
      wLoad: 22.0,
      wUnload: 22.0,
      freight: modalPreviewCalc.freightNum,
      form: tripForm,
      status: tripForm === "F3" ? "paid" : "pending",
      profit: modalPreviewCalc.net,
    };

    setTrips((prev) => [newTrip, ...prev]);
    setTripFormError(null);
    setTripModalOpen(false);
    showToast(
      `Рейс ${newTrip.route} збережено (${formatSignedUah(newTrip.profit)})`,
      "success"
    );
  }

  function handleCreateExpense(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amountNum = Number(expAmount) || 0;
    const descClean = expDesc.trim();
    if (!descClean || amountNum <= 0) {
      setExpError("Вкажіть опис витрати та суму більшу за 0 грн.");
      return;
    }

    const newExpense: DemoExpenseItem = {
      id: `EXP-${Date.now()}`,
      isoDate: expDate || "2026-12-07",
      category: expCategory,
      description: descClean,
      truck: expTruck,
      form: expForm,
      amount: amountNum,
    };

    setExpenses((prev) => [newExpense, ...prev]);
    setExpError(null);
    setExpenseModalOpen(false);
    showToast(
      `Витрату «${descClean}» (−${formatPlainUah(amountNum)}) збережено`,
      "success"
    );
  }

  function renderTripsTableRows(items: ReadonlyArray<DemoTripItem>) {
    return items.map((t) => {
      const weightDiff = Number((t.wUnload - t.wLoad).toFixed(2));
      return (
        <tr key={t.id} className="hover:bg-[#FAF7F2]/45 transition">
          <td className="py-3.5 px-4 align-top">
            <div className="font-bold text-[#262522] tabular-nums">{t.id}</div>
            <div className="text-xs text-[#7A7469] tabular-nums">
              {isoToUaDate(t.isoDate)}
            </div>
          </td>
          <td className="py-3.5 px-4 align-top">
            <div className="font-semibold text-[#262522]">{t.route}</div>
            <div className="text-xs text-[#5C5850]">{t.client}</div>
          </td>
          <td className="py-3.5 px-4 align-top">
            <div className="font-medium text-[#262522]">{t.truck}</div>
            <div className="text-xs text-[#5C5850]">{t.driver}</div>
            {t.inProgress ? (
              <div className="mt-1">
                <Badge variant="f1" dot>
                  Авто у рейсі
                </Badge>
              </div>
            ) : null}
          </td>
          <td className="py-3.5 px-4 align-top text-right tabular-nums text-[#262522]">
            {t.kmLabel}
          </td>
          <td className="py-3.5 px-4 align-top text-right tabular-nums">
            <div className="text-[#262522]">
              {t.wLoad.toFixed(1).replace(".", ",")} →{" "}
              {t.wUnload.toFixed(1).replace(".", ",")} т
            </div>
            {weightDiff < 0 ? (
              <div className="mt-1">
                <Badge variant="warning">
                  Нестача {weightDiff.toString().replace(".", ",")} т
                </Badge>
              </div>
            ) : null}
          </td>
          <td className="py-3.5 px-4 align-top text-right tabular-nums">
            <div className="font-semibold text-[#262522]">
              {formatPlainUah(t.freight)}
            </div>
            <div className="mt-1">
              <Badge variant={paymentFormBadgeVariant(t.form)}>
                {paymentFormLabel(t.form)}
              </Badge>
            </div>
          </td>
          <td className="py-3.5 px-4 align-top">
            {t.status === "paid" ? (
              <Badge variant="success" dot>
                Оплачено
              </Badge>
            ) : (
              <div className="flex flex-col items-start gap-1">
                <Badge variant="warning" dot>
                  Очікує оплати
                </Badge>
                <button
                  type="button"
                  onClick={() => handleMarkTripPaid(t.id)}
                  className="text-xs font-semibold text-[#355C56] underline hover:text-[#262522] cursor-pointer"
                >
                  Позначити оплаченим
                </button>
              </div>
            )}
          </td>
          <td
            className={[
              "py-3.5 px-4 align-top text-right tabular-nums font-bold",
              t.profit < 0 ? "text-[#A85244]" : "text-[#2E4F49]",
            ].join(" ")}
          >
            {formatSignedUah(t.profit)}
          </td>
        </tr>
      );
    });
  }

  const navItems: ReadonlyArray<{
    key: SidebarTabKey;
    label: string;
    Icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    badgeTone?: string;
  }> = [
    { key: "home", label: "Головна", Icon: Home },
    {
      key: "trips",
      label: "Рейси",
      Icon: Map,
      badge: String(periodTrips.length),
      badgeTone: "bg-black/20 text-[#E5DEC9]",
    },
    {
      key: "finance",
      label: "Фінанси",
      Icon: Coins,
      badge: "Ф1–3",
      badgeTone: "bg-[#D4A672]/25 text-[#F2D3AC]",
    },
    {
      key: "fleet",
      label: "Парк",
      Icon: Truck,
      badge: "4 авто",
      badgeTone: "bg-black/20 text-[#E5DEC9]",
    },
    {
      key: "drivers",
      label: "Водії",
      Icon: Users,
      badge: "4",
      badgeTone: "bg-black/20 text-[#E5DEC9]",
    },
    {
      key: "expenses",
      label: "Витрати",
      Icon: Receipt,
      badge: String(periodExpenses.length),
      badgeTone: "bg-[#A67562]/30 text-[#F4DFD6]",
    },
    { key: "settings", label: "Налаштування", Icon: Settings },
  ];

  const currentHeader = TAB_HEADERS[activeTab];

  return (
    <div className="min-h-screen flex flex-col">
      {/* Панель перемикання станів UI для перевірки примітивів T01 */}
      <div className="bg-[#363832] text-[#F5F0E6] border-b border-white/10 px-4 sm:px-6 py-2">
        <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2 h-2 rounded-full bg-[#8D9484]" />
            <span className="font-semibold">
              My-LOGIST • Ініціалізація та UI-система (T01):
            </span>
            <span className="text-[#C9C3B6] hidden md:inline">
              Перевірте вкладки та 4 стани інтерфейсу (`Success`, `Loading`,
              `Empty`, `UI-примітиви`)
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { key: "app", label: "Робочі вкладки" },
                { key: "primitives", label: "8 UI-примітивів T01" },
                { key: "loading", label: "Loading (Skeleton)" },
                { key: "empty", label: "Empty State" },
              ] as const
            ).map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setPreviewMode(m.key)}
                className={[
                  "px-3 py-1 rounded-full font-medium transition cursor-pointer",
                  previewMode === m.key
                    ? "bg-[#8D9484] text-[#FAF7F2]"
                    : "bg-white/10 text-[#E5DEC9] hover:bg-white/20",
                ].join(" ")}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Основний App Shell: Sidebar розтягується до самого низу сторінки */}
      <div className="w-full flex-1 p-3.5 sm:p-6 flex flex-col lg:flex-row gap-5 sm:gap-6 lg:items-stretch">
        {/* Мобільна шапка */}
        <div className="w-full flex lg:hidden items-center justify-between elev-sidebar text-[#F5F0E6] rounded-2xl px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#8D9484] flex items-center justify-center font-bold text-sm text-[#FAF7F2]">
              ML
            </div>
            <div>
              <div className="font-bold text-sm tracking-tight">My-LOGIST</div>
              <div className="text-xs text-[#C9C3B6]">
                Аудит перевезень • Ф1/Ф2/Ф3
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="px-3 py-1.5 rounded-xl bg-white/10 text-xs font-medium hover:bg-white/20 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
            Меню
          </button>
        </div>

        {/* Ліва бокова панель (до самого низу сторінки) */}
        <aside
          className={[
            mobileMenuOpen ? "flex" : "hidden",
            "lg:flex w-full lg:w-64 shrink-0 lg:self-stretch rounded-2xl elev-sidebar text-[#F5F0E6] p-4 flex-col justify-between",
          ].join(" ")}
        >
          <div>
            <div className="flex items-center gap-3 px-2 py-1.5 mb-4 border-b border-white/10 pb-4">
              <div className="w-9 h-9 rounded-xl bg-[#8D9484] flex items-center justify-center shadow-md shrink-0">
                <Truck className="w-5 h-5 text-[#FAF7F2]" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-base tracking-tight text-[#FAF7F2] leading-tight">
                  My-LOGIST
                </div>
                <div className="text-xs text-[#C9C3B6] truncate">
                  Фінанси та автопарк
                </div>
              </div>
            </div>

            <nav aria-label="Основна навігація" className="space-y-2">
              {navItems.map(({ key, label, Icon, badge, badgeTone }) => {
                const isActive = activeTab === key && previewMode === "app";
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => handleSelectTab(key)}
                    className={[
                      isActive ? "nav-btn-active font-medium" : "nav-btn-idle",
                      "w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm cursor-pointer",
                    ].join(" ")}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </span>
                    {badge ? (
                      <span
                        className={[
                          "text-xs px-2 py-0.5 rounded-full tabular-nums",
                          badgeTone ?? "bg-black/20 text-[#E5DEC9]",
                        ].join(" ")}
                      >
                        {badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Нижня секція за рискою: Шифрування + Зробити backup + Вихід */}
          <div className="mt-auto pt-5 border-t border-white/15 space-y-2.5">
            <div className="rounded-xl border border-white/10 bg-black/20 p-3 shadow-inner">
              <div className="flex items-center gap-2 text-xs font-medium text-[#E5DEC9]">
                <span className="w-2 h-2 rounded-full bg-[#8D9484]" />
                Шифрування AES-256-GCM
              </div>
              <div className="text-xs text-[#B5AFA2] mt-1">{backupLabel}</div>
            </div>

            <button
              type="button"
              onClick={handleTriggerBackupPlaceholder}
              className="nav-btn-idle w-full flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-[#F2EDE4] border border-white/10 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#D4A672]" />
              Зробити backup
            </button>

            <button
              type="button"
              onClick={async () => {
                await fetch("/api/auth/logout", { method: "POST" });
                router.push("/login");
                router.refresh();
              }}
              className="nav-btn-idle w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Вихід
            </button>
          </div>
        </aside>

        {/* Права робоча область */}
        <main className="flex-1 min-w-0 w-full space-y-5 sm:space-y-6">
          {/* Спільна шапка: заголовок зліва, а Період (від — до) і Пошук притиснуті до правого краю */}
          <header className="w-full flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#262522]">
                {currentHeader.title}
              </h1>
              <p className="text-xs sm:text-sm text-[#5C5850]">
                {currentHeader.subtitle}
              </p>
            </div>

            <div className="w-full lg:w-auto lg:ml-auto flex flex-wrap items-center justify-end gap-2.5 shrink-0">
              {/* Гнучкий вибір періоду часу: від дати — до дати */}
              <div className="elev-pill-bar inline-flex flex-wrap items-center gap-2 rounded-2xl sm:rounded-full px-3 py-1.5 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#5C5850] pl-1">
                  <Calendar className="w-4 h-4 text-[#355C56]" />
                  Період:
                </span>
                <label className="inline-flex items-center gap-1.5 text-[#5C5850]">
                  <span>від</span>
                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    aria-label="Початкова дата періоду"
                    className="ui-field rounded-full px-3 py-1 text-xs font-medium text-[#262522] tabular-nums"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[#5C5850]">
                  <span>до</span>
                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    aria-label="Кінцева дата періоду"
                    className="ui-field rounded-full px-3 py-1 text-xs font-medium text-[#262522] tabular-nums"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setDateFrom("2026-12-01");
                    setDateTo("2026-12-31");
                  }}
                  className="px-2.5 py-1 rounded-full text-xs font-medium text-[#5C5850] hover:text-[#262522] hover:bg-black/5 transition cursor-pointer"
                >
                  Скинути
                </button>
              </div>

              {/* Пошук, притиснутий до правого краю */}
              <div className="w-full sm:w-60">
                <Input
                  pill
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Пошук маршруту, авто, опису..."
                  aria-label="Пошук"
                  leftIcon={<Search className="w-4 h-4" />}
                />
              </div>

              {/* Контекстні кнопки дій лише у відповідних вкладках */}
              {activeTab === "trips" && previewMode === "app" ? (
                <Button
                  variant="primary"
                  onClick={() => setTripModalOpen(true)}
                >
                  + Додати рейс
                </Button>
              ) : null}

              {activeTab === "expenses" && previewMode === "app" ? (
                <Button
                  variant="primary"
                  onClick={() => setExpenseModalOpen(true)}
                >
                  + Додати витрати
                </Button>
              ) : null}
            </div>
          </header>

          {/* Режим Loading (Skeleton) */}
          {previewMode === "loading" ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <KpiCardSkeleton />
                <KpiCardSkeleton />
                <KpiCardSkeleton />
                <KpiCardSkeleton />
              </div>
              <TableRowsSkeleton rows={4} />
            </div>
          ) : null}

          {/* Режим Empty State */}
          {previewMode === "empty" ? (
            <EmptyState
              title="За обраний період записів ще немає"
              description="Перейдіть у вкладку «Рейси» для реєстрації нового перевезення або у вкладку «Витрати» для фіксації заправки ПММ чи ремонту."
              actionLabel="Перейти у «Рейси»"
              onAction={() => handleSelectTab("trips")}
              secondaryActionLabel="Перейти у «Витрати»"
              onSecondaryAction={() => handleSelectTab("expenses")}
            />
          ) : null}

          {/* Режим Вітрини 8 UI-примітивів T01 */}
          {previewMode === "primitives" ? (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="elev-base rounded-2xl p-5 flex flex-col justify-between h-24">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#5C5850]">
                    Base Layer
                  </span>
                  <span className="text-xs text-[#7A7469]">Level 1</span>
                </div>
                <div className="elev-raised rounded-2xl p-5 flex flex-col justify-between h-24">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#262522]">
                    Raised Layer
                  </span>
                  <span className="text-xs text-[#5C5850]">
                    Картки та форми
                  </span>
                </div>
                <div className="elev-inset rounded-2xl p-5 flex flex-col justify-between h-24">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#5C5850]">
                    Inset Layer
                  </span>
                  <span className="text-xs text-[#7A7469]">Поля та слоти</span>
                </div>
                <div className="elev-modal rounded-2xl p-5 flex flex-col justify-between h-24">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#262522]">
                    Modal Layer
                  </span>
                  <span className="text-xs text-[#5C5850]">
                    Діалоги й Toast
                  </span>
                </div>
              </div>

              <div className="elev-raised rounded-2xl p-6 space-y-5">
                <div>
                  <h2 className="text-base font-bold text-[#262522]">
                    8 типізованих UI-примітивів T01 (`src/components/ui/*`)
                  </h2>
                  <p className="text-xs text-[#5C5850]">
                    `Button`, `Input`, `Select`, `Badge`, `Modal`, `Toast`,
                    `Skeleton`, `EmptyState`
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <Input
                    label="Держномер тягача"
                    defaultValue="AA 4821 KO"
                    helperText="М’яке втиснуте поле (Inset Layer)"
                  />
                  <Input
                    label="Комерційний пробіг (км)"
                    required
                    tabular
                    defaultValue="-540"
                    error="Кілометраж має бути більшим за 0"
                  />
                  <Select
                    label="Форма оплати"
                    defaultValue="F1"
                    options={[
                      { value: "F1", label: "Ф1 — Безготівка з ПДВ (20%)" },
                      { value: "F2", label: "Ф2 — ФОП єдиний податок (5%)" },
                      { value: "F3", label: "Ф3 — Прямий розрахунок (0%)" },
                    ]}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="f1">Ф1 • ПДВ 20%</Badge>
                  <Badge variant="f2">Ф2 • ФОП 5%</Badge>
                  <Badge variant="f3">Ф3 • 0%</Badge>
                  <Badge variant="success" dot>
                    Оплачено
                  </Badge>
                  <Badge variant="warning" dot>
                    Очікує оплати
                  </Badge>
                  <Badge variant="danger">Збиток −7 500 ₴</Badge>
                  <Badge variant="archived">В архіві</Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <Button
                    variant="primary"
                    onClick={() =>
                      showToast("Перевірка Primary Button та Toast", "success")
                    }
                  >
                    Primary
                  </Button>
                  <Button variant="secondary" onClick={() => setTripModalOpen(true)}>
                    Відкрити Modal
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() =>
                      showToast("Переведено в архів (Soft Delete)", "warning")
                    }
                  >
                    Danger / Архів
                  </Button>
                  <Button variant="primary" isLoading>
                    Зберегти
                  </Button>
                </div>
              </div>
            </div>
          ) : null}

          {/* ================= РОБОЧІ ВКЛАДКИ ================= */}
          {previewMode === "app" && activeTab === "home" ? (
            <div className="space-y-5 sm:space-y-6">
              {/* Ряд 1: 4 KPI картки */}
              <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-5">
                <div className="elev-raised elev-raised-hover rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-medium text-[#5C5850]">
                      Рейси за обраний період
                    </span>
                    <span className="w-8 h-8 rounded-xl elev-inset text-[#8C6230] flex items-center justify-center">
                      <TrendingUp className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[#262522]">
                    {periodTrips.length} рейсів
                  </div>
                  <div className="mt-1.5 text-xs font-medium text-[#5C5850] tabular-nums">
                    Загальний пробіг:{" "}
                    <span className="text-[#262522] font-semibold">
                      {formatNumberSpaces(kpiStats.totalKm)} км
                    </span>
                  </div>
                </div>

                <div className="elev-raised elev-raised-hover rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-medium text-[#5C5850]">
                      Фактичні надходження
                    </span>
                    <span className="w-8 h-8 rounded-xl elev-inset text-[#355C56] flex items-center justify-center">
                      <Check className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[#262522]">
                    {formatPlainUah(kpiStats.paidSum)}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-[#355C56]">
                    Підтверджені оплати (`paid`)
                  </div>
                </div>

                <div className="elev-raised elev-raised-hover rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-medium text-[#5C5850]">
                      Очікує оплати (Дебіторка)
                    </span>
                    <span className="w-8 h-8 rounded-xl elev-inset text-[#8A4233] flex items-center justify-center">
                      <Clock className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[#8C6230]">
                    {formatPlainUah(kpiStats.pendingSum)}
                  </div>
                  <div className="mt-1.5 text-xs font-medium text-[#8A4233] tabular-nums">
                    {kpiStats.pendingCount} неоплачених рейсів
                  </div>
                </div>

                <div className="elev-raised elev-raised-hover rounded-2xl p-4 sm:p-5">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-xs font-medium text-[#5C5850]">
                      Чистий прибуток (Маржа)
                    </span>
                    <span className="w-8 h-8 rounded-xl ui-btn-primary flex items-center justify-center">
                      <Coins className="w-4 h-4" />
                    </span>
                  </div>
                  <div className="text-2xl sm:text-3xl font-bold tabular-nums text-[#355C56]">
                    {formatSignedUah(kpiStats.profitSum)}
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-[#355C56] tabular-nums">
                    Рентабельність за період: {kpiStats.marginPct}%
                  </div>
                </div>
              </section>

              {/* Ряд 2 на Головній (піднято вгору): Рейси за обраний період */}
              <section className="elev-raised rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-[#DFD8CC] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-[#262522]">
                        Рейси за обраний період
                      </h2>
                      <p className="text-xs text-[#5C5850]">
                        Зведений перелік перевезень за вибрані дати «від — до»
                      </p>
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => handleSelectTab("trips")}
                    >
                      Відкрити вкладку «Рейси» →
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <div
                      role="group"
                      aria-label="Фільтр рейсів на головній"
                      className="elev-inset p-1 rounded-full flex flex-wrap items-center gap-1 text-xs"
                    >
                      {(
                        [
                          { key: "ALL", label: "Усі" },
                          { key: "PAID", label: "Оплачені" },
                          { key: "PENDING", label: "Очікує оплату" },
                          { key: "IN_TRIP", label: "Авто у рейсі" },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.key}
                          type="button"
                          onClick={() => setHomeTripFilter(f.key)}
                          className={[
                            "px-3 py-1 rounded-full transition cursor-pointer",
                            homeTripFilter === f.key
                              ? "font-semibold ui-btn-primary"
                              : "font-medium text-[#5C5850] hover:text-[#262522]",
                          ].join(" ")}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    <select
                      aria-label="Фільтр по водію"
                      value={homeDriverFilter}
                      onChange={(e) => setHomeDriverFilter(e.target.value)}
                      className="ui-field rounded-full px-3.5 py-1.5 text-xs font-medium text-[#262522] cursor-pointer"
                    >
                      <option value="ALL">Усі водії</option>
                      {driverOptions.map((driver) => (
                        <option key={driver} value={driver}>
                          {driver}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Фільтр по авто"
                      value={homeTruckFilter}
                      onChange={(e) => setHomeTruckFilter(e.target.value)}
                      className="ui-field rounded-full px-3.5 py-1.5 text-xs font-medium text-[#262522] cursor-pointer"
                    >
                      <option value="ALL">Усі авто</option>
                      {truckOptions.map((truck) => (
                        <option key={truck} value={truck}>
                          {truck}
                        </option>
                      ))}
                    </select>

                    {homeTripFilter !== "ALL" ||
                    homeDriverFilter !== "ALL" ||
                    homeTruckFilter !== "ALL" ? (
                      <button
                        type="button"
                        onClick={() => {
                          setHomeTripFilter("ALL");
                          setHomeDriverFilter("ALL");
                          setHomeTruckFilter("ALL");
                        }}
                        className="px-3 py-1.5 rounded-full text-xs font-medium text-[#8A4233] hover:bg-black/5 transition cursor-pointer"
                      >
                        Скинути фільтри
                      </button>
                    ) : null}
                  </div>
                </div>

                {filteredHomeTrips.length === 0 ? (
                  <EmptyState
                    compact
                    title="За вибраними фільтрами рейсів не знайдено"
                    description="Змініть статус оплати, водія, авто або діапазон дат «від — до»."
                    actionLabel="Скинути всі фільтри"
                    onAction={() => {
                      setDateFrom("2026-12-01");
                      setDateTo("2026-12-31");
                      setSearchQuery("");
                      setHomeTripFilter("ALL");
                      setHomeDriverFilter("ALL");
                      setHomeTruckFilter("ALL");
                    }}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[780px]">
                      <thead>
                        <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                          <th className="py-3 px-4">Рейс / Дата</th>
                          <th className="py-3 px-4">Маршрут і Замовник</th>
                          <th className="py-3 px-4">ТЗ та Водій</th>
                          <th className="py-3 px-4 text-right">Пробіг</th>
                          <th className="py-3 px-4 text-right">Тоннаж</th>
                          <th className="py-3 px-4 text-right">Фрахт</th>
                          <th className="py-3 px-4">Статус оплати</th>
                          <th className="py-3 px-4 text-right">
                            Чистий прибуток
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                        {renderTripsTableRows(filteredHomeTrips)}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Ряд 3 на Головній (під таблицею): Баланс Ф1/Ф2/Ф3 + Структура витрат */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 elev-raised rounded-2xl p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                    <div>
                      <h2 className="text-base font-bold text-[#262522]">
                        Баланс за формами оплати (Ф1 • Ф2 • Ф3)
                      </h2>
                      <p className="text-xs text-[#5C5850]">
                        Клік по формі оплати відкриє відфільтрований реєстр у
                        вкладці «Рейси»
                      </p>
                    </div>
                    <span className="px-3 py-1 rounded-full elev-inset text-xs font-medium text-[#355C56]">
                      Ф1 20% • Ф2 5% • Ф3 0%
                    </span>
                  </div>

                  <div className="flex flex-col sm:flex-row items-center gap-6">
                    <div className="relative w-40 h-40 shrink-0 flex items-center justify-center rounded-full elev-inset p-2">
                      <svg
                        className="w-full h-full -rotate-90"
                        viewBox="0 0 120 120"
                      >
                        <circle
                          cx="60"
                          cy="60"
                          r="46"
                          fill="none"
                          stroke="#DDD6C9"
                          strokeWidth="14"
                        />
                        <circle
                          cx="60"
                          cy="60"
                          r="46"
                          fill="none"
                          stroke="#4A6B82"
                          strokeWidth="14"
                          strokeDasharray="136 289"
                          strokeDashoffset="0"
                        />
                        <circle
                          cx="60"
                          cy="60"
                          r="46"
                          fill="none"
                          stroke="#C99B63"
                          strokeWidth="14"
                          strokeDasharray="58 289"
                          strokeDashoffset="-136"
                        />
                        <circle
                          cx="60"
                          cy="60"
                          r="46"
                          fill="none"
                          stroke="#3B5E58"
                          strokeWidth="14"
                          strokeDasharray="95 289"
                          strokeDashoffset="-194"
                        />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-2">
                        <span className="text-xs text-[#5C5850]">Фрахт</span>
                        <span className="text-sm font-bold tabular-nums text-[#262522]">
                          {formatPlainUah(kpiStats.totalFreight)}
                        </span>
                      </div>
                    </div>

                    <div className="flex-1 w-full space-y-2.5">
                      {(
                        [
                          {
                            code: "F1",
                            title: "Ф1 — Безготівка з ПДВ (20%)",
                            dotColor: "bg-[#4A6B82]",
                            data: kpiStats.f1,
                          },
                          {
                            code: "F2",
                            title: "Ф2 — ФОП єдиний податок (5%)",
                            dotColor: "bg-[#C99B63]",
                            data: kpiStats.f2,
                          },
                          {
                            code: "F3",
                            title: "Ф3 — Прямий розрахунок (0%)",
                            dotColor: "bg-[#3B5E58]",
                            data: kpiStats.f3,
                          },
                        ] as const
                      ).map((row) => (
                        <button
                          key={row.code}
                          type="button"
                          onClick={() => {
                            setActiveTab("trips");
                            setTripFilter(row.code);
                          }}
                          className="w-full text-left p-3 rounded-xl elev-base hover:brightness-[1.02] transition flex items-center justify-between gap-2 cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={[
                                "w-3 h-3 rounded-full shrink-0",
                                row.dotColor,
                              ].join(" ")}
                            />
                            <div>
                              <div className="text-xs font-bold text-[#262522]">
                                {row.title}
                              </div>
                              <div className="text-xs text-[#5C5850] tabular-nums">
                                Отримано: {formatPlainUah(row.data.paid)} •
                                Дебіторка: {formatPlainUah(row.data.pending)}
                              </div>
                            </div>
                          </div>
                          <span className="text-sm font-bold tabular-nums text-[#262522]">
                            {formatPlainUah(row.data.total)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-5 elev-raised rounded-2xl p-5 flex flex-col justify-between">
                  <div className="flex items-center justify-between mb-3.5">
                    <div>
                      <h2 className="text-base font-bold text-[#262522]">
                        Структура витрат автопарку
                      </h2>
                      <p className="text-xs text-[#5C5850]">
                        Операційні витрати:{" "}
                        <span className="font-semibold text-[#262522] tabular-nums">
                          {formatPlainUah(kpiStats.expTotal)}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSelectTab("expenses")}
                      className="text-xs font-semibold text-[#355C56] hover:underline cursor-pointer"
                    >
                      Усі витрати →
                    </button>
                  </div>

                  <div className="space-y-3.5">
                    {(
                      [
                        {
                          label: "1. ПММ (Дизель WOG / OKKO)",
                          val: kpiStats.expFuel,
                          color: "bg-[#3B5E58]",
                        },
                        {
                          label: "2. Ремонти, ТО та запчастини",
                          val: kpiStats.expRepair,
                          color: "bg-[#A67562]",
                        },
                        {
                          label: "3. Стоянки, ваги та дорожні збори",
                          val: kpiStats.expOther,
                          color: "bg-[#C99B63]",
                        },
                      ] as const
                    ).map((bar) => {
                      const pct =
                        kpiStats.expTotal > 0
                          ? Math.round((bar.val / kpiStats.expTotal) * 100)
                          : 0;
                      return (
                        <div key={bar.label}>
                          <div className="flex justify-between text-xs mb-1">
                            <span className="font-medium text-[#262522]">
                              {bar.label}
                            </span>
                            <span className="tabular-nums font-semibold text-[#262522]">
                              {formatPlainUah(bar.val)}{" "}
                              <span className="text-[#7A7469] font-normal">
                                ({pct}%)
                              </span>
                            </span>
                          </div>
                          <div className="h-2.5 rounded-full elev-inset overflow-hidden p-0.5">
                            <div
                              className={[
                                "h-full rounded-full",
                                bar.color,
                              ].join(" ")}
                              style={{ width: `${Math.max(pct, 4)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            </div>
          ) : null}

          {/* Вкладка «Рейси» (кнопка «+ Додати рейс» справа у шапці) */}
          {previewMode === "app" && activeTab === "trips" ? (
            <section className="elev-raised rounded-2xl overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[#DFD8CC] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#262522]">
                    Реєстр усіх перевезень
                  </h2>
                  <p className="text-xs text-[#5C5850]">
                    Фільтрація за формами оплати Ф1/Ф2/Ф3, дебіторкою та
                    відхиленнями тоннажу
                  </p>
                </div>
                <div className="elev-inset p-1 rounded-full flex flex-wrap items-center gap-1 text-xs">
                  {(
                    [
                      { key: "ALL", label: "Усі" },
                      { key: "F1", label: "Ф1" },
                      { key: "F2", label: "Ф2" },
                      { key: "F3", label: "Ф3" },
                      { key: "PENDING", label: "Дебіторка" },
                      { key: "ALERT", label: "Збиток / Нестача" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setTripFilter(f.key)}
                      className={[
                        "px-3 py-1 rounded-full transition cursor-pointer",
                        tripFilter === f.key
                          ? "font-semibold ui-btn-primary"
                          : "font-medium text-[#5C5850] hover:text-[#262522]",
                      ].join(" ")}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredRegistryTrips.length === 0 ? (
                <EmptyState
                  compact
                  title="За обраними фільтрами рейсів не знайдено"
                  description="Змініть період «від — до» або скиньте активні фільтри форми оплати."
                  actionLabel="Скинути фільтри"
                  onAction={() => {
                    setTripFilter("ALL");
                    setSearchQuery("");
                    setDateFrom("2026-12-01");
                    setDateTo("2026-12-31");
                  }}
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                        <th className="py-3 px-4">Рейс / Дата</th>
                        <th className="py-3 px-4">Маршрут і Замовник</th>
                        <th className="py-3 px-4">ТЗ та Водій</th>
                        <th className="py-3 px-4 text-right">Пробіг</th>
                        <th className="py-3 px-4 text-right">
                          Тоннаж (Зав → Вив)
                        </th>
                        <th className="py-3 px-4 text-right">Фрахт / Форма</th>
                        <th className="py-3 px-4">Статус оплати</th>
                        <th className="py-3 px-4 text-right">
                          Чистий прибуток
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                      {renderTripsTableRows(filteredRegistryTrips)}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}

          {/* Вкладка «Витрати» під «Водії» (кнопка «+ Додати витрати» справа у шапці) */}
          {previewMode === "app" && activeTab === "expenses" ? (
            <div className="space-y-5">
              <section className="grid grid-cols-1 sm:grid-cols-3 gap-4 sm:gap-5">
                <div className="elev-raised rounded-2xl p-4 sm:p-5">
                  <div className="text-xs font-medium text-[#5C5850]">
                    Усього витрат за період
                  </div>
                  <div className="text-2xl font-bold tabular-nums text-[#A85244] mt-1.5">
                    −{formatPlainUah(kpiStats.expTotal)}
                  </div>
                  <div className="text-xs text-[#5C5850] mt-1">
                    Єдине джерело `FinancialTransaction`
                  </div>
                </div>
                <div className="elev-raised rounded-2xl p-4 sm:p-5">
                  <div className="text-xs font-medium text-[#5C5850]">
                    ПММ (Заправки АЗС)
                  </div>
                  <div className="text-2xl font-bold tabular-nums text-[#262522] mt-1.5">
                    −{formatPlainUah(kpiStats.expFuel)}
                  </div>
                  <div className="text-xs text-[#355C56] font-medium mt-1">
                    WOG, OKKO • контроль літражу
                  </div>
                </div>
                <div className="elev-raised rounded-2xl p-4 sm:p-5">
                  <div className="text-xs font-medium text-[#5C5850]">
                    Ремонти, ТО та стоянки
                  </div>
                  <div className="text-2xl font-bold tabular-nums text-[#262522] mt-1.5">
                    −{formatPlainUah(kpiStats.expRepair + kpiStats.expOther)}
                  </div>
                  <div className="text-xs text-[#8C6230] font-medium mt-1">
                    Планові ТО та витрати в дорозі
                  </div>
                </div>
              </section>

              <section className="elev-raised rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-[#DFD8CC] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#262522]">
                      Журнал витрат автопарку
                    </h2>
                    <p className="text-xs text-[#5C5850]">
                      Фіксація витрат за допомогою кнопки «+ Додати витрати» у
                      верхній панелі
                    </p>
                  </div>
                  <div className="elev-inset p-1 rounded-full flex flex-wrap items-center gap-1 text-xs">
                    {(
                      [
                        "ALL",
                        "ПММ",
                        "Ремонт / ТО",
                        "Стоянка / Інше",
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setExpenseFilter(cat)}
                        className={[
                          "px-3 py-1 rounded-full transition cursor-pointer",
                          expenseFilter === cat
                            ? "font-semibold ui-btn-primary"
                            : "font-medium text-[#5C5850] hover:text-[#262522]",
                        ].join(" ")}
                      >
                        {cat === "ALL" ? "Усі" : cat}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredExpenses.length === 0 ? (
                  <EmptyState
                    compact
                    title="За обраними умовами витрат не знайдено"
                    description="Скиньте фільтр категорії або розширте діапазон дат «від — до»."
                    actionLabel="Скинути фільтри"
                    onAction={() => {
                      setExpenseFilter("ALL");
                      setSearchQuery("");
                    }}
                  />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[700px]">
                      <thead>
                        <tr className="bg-[#E8E2D7]/75 border-b border-[#DFD8CC] text-xs font-semibold text-[#5C5850]">
                          <th className="py-3 px-4">Дата</th>
                          <th className="py-3 px-4">Категорія</th>
                          <th className="py-3 px-4">Опис витрати</th>
                          <th className="py-3 px-4">Транспортний засіб</th>
                          <th className="py-3 px-4">Форма</th>
                          <th className="py-3 px-4 text-right">Сума</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2DBD0] text-xs sm:text-sm">
                        {filteredExpenses.map((item) => (
                          <tr
                            key={item.id}
                            className="hover:bg-[#FAF7F2]/45 transition"
                          >
                            <td className="py-3.5 px-4 tabular-nums font-medium text-[#262522]">
                              {isoToUaDate(item.isoDate)}
                            </td>
                            <td className="py-3.5 px-4">
                              <Badge
                                variant={
                                  item.category === "ПММ"
                                    ? "success"
                                    : item.category === "Ремонт / ТО"
                                      ? "danger"
                                      : "warning"
                                }
                              >
                                {item.category}
                              </Badge>
                            </td>
                            <td className="py-3.5 px-4 font-medium text-[#262522]">
                              {item.description}
                            </td>
                            <td className="py-3.5 px-4 text-[#5C5850]">
                              {item.truck}
                            </td>
                            <td className="py-3.5 px-4">
                              <Badge
                                variant={paymentFormBadgeVariant(item.form)}
                              >
                                {paymentFormLabel(item.form)}
                              </Badge>
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-bold text-[#A85244]">
                              −{formatPlainUah(item.amount)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          ) : null}

          {/* Інші вкладки (T05, T06, T07, T11) */}
          {previewMode === "app" &&
          !["home", "trips", "expenses"].includes(activeTab) ? (
            <EmptyState
              title={currentHeader.title}
              description={currentHeader.subtitle}
              actionLabel="На Головну панель"
              onAction={() => handleSelectTab("home")}
              secondaryActionLabel="Відкрити «Рейси»"
              onSecondaryAction={() => handleSelectTab("trips")}
            />
          ) : null}
        </main>
      </div>

      {/* Модальне вікно «+ Додати рейс» на базі UI-примітивів T01 */}
      <Modal
        isOpen={tripModalOpen}
        onClose={() => setTripModalOpen(false)}
        title="Додати новий рейс"
        subtitle="Попередній розрахунок маржі рейсу"
      >
        <form onSubmit={handleCreateTrip} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Input
              label="Дата рейсу"
              type="date"
              required
              tabular
              value={tripDate}
              onChange={(e) => setTripDate(e.target.value)}
            />
            <Input
              label="Звідки (Точка А)"
              required
              value={tripOrigin}
              onChange={(e) => setTripOrigin(e.target.value)}
            />
            <Input
              label="Куди (Точка Б)"
              required
              value={tripDestination}
              onChange={(e) => setTripDestination(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Input
              label="Пробіг (км)"
              type="number"
              required
              tabular
              value={tripKm}
              onChange={(e) => setTripKm(e.target.value)}
            />
            <Input
              label="Фрахт (₴)"
              type="number"
              required
              tabular
              value={tripFreight}
              onChange={(e) => setTripFreight(e.target.value)}
            />
            <Select
              label="Форма оплати"
              required
              value={tripForm}
              onChange={(e) =>
                setTripForm(e.target.value as PaymentFormCode)
              }
              options={[
                { value: "F1", label: "Ф1 (ПДВ 20%)" },
                { value: "F2", label: "Ф2 (ФОП 5%)" },
                { value: "F3", label: "Ф3 (Готівка 0%)" },
              ]}
            />
          </div>

          {tripFormError ? (
            <p
              role="alert"
              className="text-xs font-semibold text-[#9C5246] ui-field-error rounded-xl px-3.5 py-2.5"
            >
              {tripFormError}
            </p>
          ) : null}

          <div className="elev-inset rounded-xl p-4 space-y-1.5 text-xs tabular-nums">
            <div className="flex justify-between text-[#5C5850]">
              <span>Податок за обраною формою:</span>
              <span className="font-medium text-[#262522]">
                −{formatPlainUah(modalPreviewCalc.tax)}
              </span>
            </div>
            <div className="flex justify-between text-[#5C5850]">
              <span>Орієнтовні витрати (ПММ + ЗП 15% + добові):</span>
              <span className="font-medium text-[#262522]">
                −{formatPlainUah(modalPreviewCalc.estExpenses)}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-[#D5CEC2] text-sm font-bold">
              <span className="text-[#262522]">
                Прогнозований чистий прибуток:
              </span>
              <span
                className={
                  modalPreviewCalc.net < 0
                    ? "text-[#A85244]"
                    : "text-[#355C56]"
                }
              >
                {formatSignedUah(modalPreviewCalc.net)}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="secondary"
              onClick={() => setTripModalOpen(false)}
            >
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              Зберегти рейс
            </Button>
          </div>
        </form>
      </Modal>

      {/* Модальне вікно «+ Додати витрати» */}
      <Modal
        isOpen={expenseModalOpen}
        onClose={() => setExpenseModalOpen(false)}
        title="Додати витрату автопарку"
        subtitle="Синхронізація з FinancialTransaction без подвійного обліку"
      >
        <form onSubmit={handleCreateExpense} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Дата витрати"
              type="date"
              required
              tabular
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
            />
            <Select
              label="Категорія витрати"
              required
              value={expCategory}
              onChange={(e) =>
                setExpCategory(e.target.value as ExpenseCategory)
              }
              options={[
                { value: "ПММ", label: "ПММ (Дизель / AdBlue)" },
                { value: "Ремонт / ТО", label: "Ремонт / ТО та запчастини" },
                { value: "Стоянка / Інше", label: "Стоянка / Ваги / Дорога" },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <Select
              label="Тягач"
              value={expTruck}
              onChange={(e) => setExpTruck(e.target.value)}
              options={[
                {
                  value: "DAF XF 105 • AA 4821 KO",
                  label: "DAF • AA 4821 KO",
                },
                { value: "MAN TGX • AA 7710 KM", label: "MAN • AA 7710 KM" },
                {
                  value: "Volvo FH 13 • AA 3309 CB",
                  label: "Volvo • AA 3309 CB",
                },
                {
                  value: "Scania R450 • AA 8820 HT",
                  label: "Scania • AA 8820 HT",
                },
              ]}
            />
            <Select
              label="Форма оплати"
              required
              value={expForm}
              onChange={(e) =>
                setExpForm(e.target.value as PaymentFormCode)
              }
              options={[
                { value: "F1", label: "Ф1 (з ПДВ)" },
                { value: "F2", label: "Ф2 (ФОП)" },
                { value: "F3", label: "Ф3 (Готівка/Картка)" },
              ]}
            />
            <Input
              label="Сума (₴)"
              type="number"
              required
              tabular
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
            />
          </div>

          <Input
            label="Опис / АЗС / Деталі"
            required
            value={expDesc}
            error={expError ?? undefined}
            onChange={(e) => setExpDesc(e.target.value)}
          />

          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="secondary"
              onClick={() => setExpenseModalOpen(false)}
            >
              Скасувати
            </Button>
            <Button type="submit" variant="primary">
              Зберегти витрату
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
