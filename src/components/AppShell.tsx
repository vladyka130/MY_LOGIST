"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Coins,
  Home,
  LogOut,
  Map,
  Menu,
  Receipt,
  Settings,
  Truck,
  Users,
} from "lucide-react";

interface AppShellProps {
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

const NAV_LINKS = [
  { href: "/", label: "Головна", Icon: Home, activePrefix: "/" },
  { href: "/?tab=trips", label: "Рейси", Icon: Map, activePrefix: "/trips" },
  {
    href: "/?tab=expenses",
    label: "Витрати",
    Icon: Receipt,
    activePrefix: "/expenses",
  },
  {
    href: "/?tab=finance",
    label: "Фінанси",
    Icon: Coins,
    activePrefix: "/finance",
  },
  { href: "/fleet", label: "Парк", Icon: Truck, activePrefix: "/fleet" },
  {
    href: "/?tab=drivers",
    label: "Водії",
    Icon: Users,
    activePrefix: "/drivers",
  },
  {
    href: "/?tab=settings",
    label: "Налаштування",
    Icon: Settings,
    activePrefix: "/settings",
  },
] as const;

export function AppShell({
  title,
  subtitle,
  headerActions,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.assign("/login");
  }

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-5 lg:px-6 py-4 sm:py-5 flex flex-col lg:flex-row gap-4 sm:gap-5">
        <div className="lg:hidden flex items-center justify-between elev-raised rounded-2xl px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-xl ui-btn-primary flex items-center justify-center">
              <Truck className="w-4 h-4" />
            </span>
            <span className="font-bold text-base tracking-tight text-[#262522]">
              My-LOGIST
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="p-2 rounded-xl elev-inset text-[#262522]"
            aria-label="Меню"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>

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
              {NAV_LINKS.map(({ href, label, Icon, activePrefix }) => {
                const isActive =
                  activePrefix === "/"
                    ? pathname === "/"
                    : pathname.startsWith(activePrefix);
                return (
                  <Link
                    key={label}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={[
                      isActive ? "nav-btn-active font-medium" : "nav-btn-idle",
                      "w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-sm cursor-pointer",
                    ].join(" ")}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{label}</span>
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="mt-auto pt-5 border-t border-white/15 space-y-2.5">
            <div className="rounded-xl border border-white/10 bg-black/20 p-3 shadow-inner">
              <div className="flex items-center gap-2 text-xs font-medium text-[#E5DEC9]">
                <span className="w-2 h-2 rounded-full bg-[#8D9484]" />
                Шифрування AES-256-GCM
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                void handleLogout();
                router.refresh();
              }}
              className="nav-btn-idle w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Вихід
            </button>
          </div>
        </aside>

        <main className="flex-1 min-w-0 w-full space-y-5 sm:space-y-6">
          <header className="elev-raised rounded-2xl px-4 sm:px-5 py-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#262522]">
                {title}
              </h1>
              {subtitle ? (
                <p className="text-xs sm:text-sm text-[#5C5850] mt-0.5">
                  {subtitle}
                </p>
              ) : null}
            </div>
            {headerActions ? (
              <div className="flex flex-wrap items-center gap-2.5">
                {headerActions}
              </div>
            ) : null}
          </header>

          {children}
        </main>
      </div>
    </div>
  );
}
