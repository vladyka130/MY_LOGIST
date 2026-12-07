import type { Metadata } from "next";
import { ToastProvider } from "@/components/ui";
import "./globals.css";

export const metadata: Metadata = {
  title: "My-LOGIST — Логістичний та фінансовий аудит перевезень",
  description:
    "Вебзастосунок для логістичного та фінансового аудиту вантажних перевезень (Ф1 / Ф2 / Ф3, автопарк, водії, витрати та дебіторка).",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="uk">
      <body className="antialiased min-h-screen">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
