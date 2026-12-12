import { NextResponse, type NextRequest } from "next/server";
import { isDeclaredBodyTooLarge } from "@/lib/http";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/lib/session";

const PUBLIC_AUTH_ROUTES = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/me",
]);

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** Резервні копії йдуть тим самим middleware, тому ліміт — з запасом. */
const MAX_API_BODY_BYTES = 24 * 1024 * 1024;

const isProduction = process.env.NODE_ENV === "production";

function securityHeaders(): HeadersInit {
  const scriptSrc = isProduction
    ? "'self' 'unsafe-inline'"
    : "'self' 'unsafe-inline' 'unsafe-eval'";
  const connectSrc = isProduction ? "'self'" : "'self' ws: wss:";
  // Dev-бандл Turbopack вантажить HMR-воркер з blob:, у продакшені це зайве.
  const workerSrc = isProduction ? "'self'" : "'self' blob:";
  const childSrc = isProduction ? "'self'" : "'self' blob:";

  const contentSecurityPolicy = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data:",
    `connect-src ${connectSrc}`,
    `worker-src ${workerSrc}`,
    `child-src ${childSrc}`,
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");

  const headers: Record<string, string> = {
    "content-security-policy": contentSecurityPolicy,
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "permissions-policy":
      "camera=(), microphone=(), geolocation=(), payment=(), usb=(), magnetometer=()",
    "cross-origin-opener-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
  };
  if (isProduction) {
    // HTTPS (TLS 1.3) вимагається деплоєм, тому HSTS має сенс лише там.
    headers["strict-transport-security"] =
      "max-age=31536000; includeSubDomains";
  }
  return headers;
}

function jsonError(status: number, error: string, extra?: HeadersInit) {
  return withSecurityHeaders(
    NextResponse.json({ error }, { status, headers: extra })
  );
}

/**
 * Фінансові дані не повинні осідати в кеші браузера чи проміжного проксі.
 */
function noStoreHeaders(): HeadersInit {
  return { "cache-control": "no-store, max-age=0", pragma: "no-cache" };
}

function withSecurityHeaders<T extends NextResponse>(response: T): T {
  for (const [name, value] of Object.entries(securityHeaders())) {
    response.headers.set(name, value);
  }
  return response;
}

function isCrossSiteWrite(request: NextRequest): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite === "cross-site" || secFetchSite === "same-site") {
    return true;
  }
  const origin = request.headers.get("origin");
  if (!origin) return false;
  try {
    return new URL(origin).host !== request.nextUrl.host;
  } catch {
    return true;
  }
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Статичні ресурси Next.js пропускаємо без перевірки сесії
  if (pathname.startsWith("/_next") || pathname === "/favicon.ico") {
    return NextResponse.next();
  }

  // Межі тіла та same-origin діють і для анонімних auth-ендпоінтів
  if (pathname.startsWith("/api/")) {
    if (
      STATE_CHANGING_METHODS.has(request.method) &&
      isDeclaredBodyTooLarge(request.headers, MAX_API_BODY_BYTES)
    ) {
      return jsonError(
        413,
        "Файл або запит завеликий для обробки. Спробуйте меншу резервну копію."
      );
    }
    if (STATE_CHANGING_METHODS.has(request.method) && isCrossSiteWrite(request)) {
      return jsonError(
        403,
        "Запит з іншого сайту заблоковано. Оновіть сторінку та повторіть дію."
      );
    }
  }

  // Ендпоінти входу/виходу доступні анонімно, але теж під захисними заголовками
  if (PUBLIC_AUTH_ROUTES.has(pathname)) {
    return withSecurityHeaders(
      NextResponse.next({ headers: noStoreHeaders() })
    );
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await verifySessionToken(token);

  if (pathname === "/login") {
    if (session) {
      return withSecurityHeaders(
        NextResponse.redirect(new URL("/", request.url))
      );
    }
    return withSecurityHeaders(NextResponse.next());
  }

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return jsonError(401, "Необхідна авторизація");
    }
    const loginUrl = new URL("/login", request.url);
    return withSecurityHeaders(NextResponse.redirect(loginUrl));
  }

  if (pathname.startsWith("/api/")) {
    return withSecurityHeaders(
      NextResponse.next({ headers: noStoreHeaders() })
    );
  }

  return withSecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
