import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyPassword } from "@/lib/auth";
import {
  BodyTooLargeError,
  InvalidJsonBodyError,
  readJsonBody,
} from "@/lib/http";
import { prisma } from "@/lib/prisma";
import {
  checkRateLimit,
  clientScope,
  formatRetryAfter,
  LOGIN_RATE_LIMIT,
  LOGIN_RATE_WINDOW_MS,
  registerFailure,
  resetRateLimit,
} from "@/lib/rate-limit";
import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/session";

const LOGIN_MAX_BODY_BYTES = 8 * 1024;

const loginSchema = z.object({
  password: z.string().min(1, "Введіть пароль"),
});

export async function POST(request: Request) {
  const scope = clientScope(request.headers);
  const key = `login:${scope}`;

  try {
    const decision = checkRateLimit(key, LOGIN_RATE_LIMIT, LOGIN_RATE_WINDOW_MS);
    if (!decision.allowed) {
      const minutes = formatRetryAfter(decision.retryAfterMs);
      return NextResponse.json(
        {
          error: `Забагато невдалих спроб входу. Спробуйте ще раз через ${minutes} хв.`,
        },
        {
          status: 429,
          headers: {
            "retry-after": String(Math.ceil(decision.retryAfterMs / 1000)),
          },
        }
      );
    }

    let body: unknown;
    try {
      body = await readJsonBody(request, LOGIN_MAX_BODY_BYTES);
    } catch (error) {
      if (error instanceof BodyTooLargeError) {
        return NextResponse.json(
          { error: "Запит завеликий для входу" },
          { status: 413 }
        );
      }
      if (error instanceof InvalidJsonBodyError) {
        return NextResponse.json(
          { error: "Введіть пароль для входу" },
          { status: 400 }
        );
      }
      throw error;
    }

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
      const afterFailure = registerFailure(
        key,
        LOGIN_RATE_LIMIT,
        LOGIN_RATE_WINDOW_MS
      );
      if (!afterFailure.allowed) {
        const minutes = formatRetryAfter(afterFailure.retryAfterMs);
        return NextResponse.json(
          {
            error: `Забагато невдалих спроб входу. Спробуйте ще раз через ${minutes} хв.`,
          },
          {
            status: 429,
            headers: {
              "retry-after": String(Math.ceil(afterFailure.retryAfterMs / 1000)),
            },
          }
        );
      }
      return NextResponse.json(
        { error: "Невірний пароль. Спробуйте ще раз" },
        { status: 401 }
      );
    }

    resetRateLimit(key);
    const token = await signSessionToken();
    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions());
    return response;
  } catch {
    return NextResponse.json(
      { error: "Помилка сервера при авторизації" },
      { status: 500 }
    );
  }
}
