import { NextResponse } from "next/server";
import { hashPassword, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { appSettingsUpdateSchema } from "@/lib/validators";

export async function GET() {
  try {
    const settings = await prisma.appSettings.findUnique({
      where: { id: "singleton" },
      select: {
        id: true,
        companyName: true,
        taxRateF1Percent: true,
        taxRateF2Percent: true,
        taxRateF3Percent: true,
        defaultPerDiemUah: true,
        lastBackupAt: true,
      },
    });

    if (!settings) {
      return NextResponse.json(
        { error: "Налаштування не знайдено" },
        { status: 404 }
      );
    }

    return NextResponse.json({ settings }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Не вдалося завантажити налаштування" },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const parsed = appSettingsUpdateSchema.safeParse(body);

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!fieldErrors[key]) {
          fieldErrors[key] = issue.message;
        }
      }
      return NextResponse.json(
        { error: "Перевірте коректність налаштувань", fieldErrors },
        { status: 400 }
      );
    }

    const existing = await prisma.appSettings.findUnique({
      where: { id: "singleton" },
    });
    if (!existing) {
      return NextResponse.json(
        { error: "Налаштування не знайдено" },
        { status: 404 }
      );
    }

    const { currentPassword, newPassword, ...rest } = parsed.data;
    let nextPasswordHash: string | undefined;

    if (newPassword) {
      if (
        !currentPassword ||
        !verifyPassword(currentPassword, existing.authPasswordHash)
      ) {
        return NextResponse.json(
          {
            error: "Поточний пароль вказано невірно",
            fieldErrors: {
              currentPassword: "Поточний пароль вказано невірно",
            },
          },
          { status: 400 }
        );
      }
      nextPasswordHash = hashPassword(newPassword);
    }

    const updated = await prisma.appSettings.update({
      where: { id: "singleton" },
      data: {
        ...rest,
        ...(nextPasswordHash ? { authPasswordHash: nextPasswordHash } : {}),
      },
      select: {
        id: true,
        companyName: true,
        taxRateF1Percent: true,
        taxRateF2Percent: true,
        taxRateF3Percent: true,
        defaultPerDiemUah: true,
        lastBackupAt: true,
      },
    });

    return NextResponse.json(
      {
        settings: updated,
        passwordChanged: Boolean(nextPasswordHash),
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json(
      { error: "Не вдалося оновити налаштування" },
      { status: 500 }
    );
  }
}
