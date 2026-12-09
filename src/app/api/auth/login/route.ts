import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/session";

const loginSchema = z.object({
  password: z.string().min(1, "Введіть пароль"),
});

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as unknown;
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Введіть пароль для входу" },
        { status: 400 }
      );
    }

    const settings = await prisma.appSettings.findUnique({
      where: { id: "singleton" },
      select: { authPasswordHash: true },
    });

    if (
      !settings ||
      !verifyPassword(parsed.data.password, settings.authPasswordHash)
    ) {
      return NextResponse.json(
        { error: "Невірний пароль. Спробуйте ще раз" },
        { status: 401 }
      );
    }

    const token = await signSessionToken();
    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set(
      SESSION_COOKIE_NAME,
      token,
      getSessionCookieOptions()
    );
    return response;
  } catch {
    return NextResponse.json(
      { error: "Помилка сервера при авторизації" },
      { status: 500 }
    );
  }
}
