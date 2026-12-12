/** Захищене читання тіла запиту: API приймає лише обмежений за розміром JSON. */

export const DEFAULT_MAX_JSON_BODY_BYTES = 2 * 1024 * 1024;
export const BACKUP_MAX_JSON_BODY_BYTES = 16 * 1024 * 1024;

export class BodyTooLargeError extends Error {
  constructor(public readonly maxBytes: number) {
    super(`Тіло запиту перевищує дозволений ліміт ${maxBytes} байтів`);
    this.name = "BodyTooLargeError";
  }
}

export class InvalidJsonBodyError extends Error {
  constructor() {
    super("Тіло запиту не є коректним JSON");
    this.name = "InvalidJsonBodyError";
  }
}

export function isDeclaredBodyTooLarge(
  headers: Headers,
  maxBytes: number
): boolean {
  const declared = Number(headers.get("content-length"));
  return Number.isFinite(declared) && declared > maxBytes;
}

/** Швидка відмова за заявленим розміром, щоб не читати заведомо зайве. */
export function assertDeclaredBodySize(
  headers: Headers,
  maxBytes: number
): void {
  if (isDeclaredBodyTooLarge(headers, maxBytes)) {
    throw new BodyTooLargeError(maxBytes);
  }
}

export async function readJsonBody(
  request: Request,
  maxBytes = DEFAULT_MAX_JSON_BODY_BYTES
): Promise<unknown> {
  assertDeclaredBodySize(request.headers, maxBytes);

  if (!request.body) {
    throw new InvalidJsonBodyError();
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let received = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        // Content-Length можна збрехати, тому фактичний потік теж рахуємо.
        if (received > maxBytes) {
          await reader.cancel().catch(() => undefined);
          throw new BodyTooLargeError(maxBytes);
        }
        text += decoder.decode(value, { stream: true });
      }
    }
    text += decoder.decode();
  } finally {
    reader.releaseLock();
  }

  if (!text.trim()) throw new InvalidJsonBodyError();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new InvalidJsonBodyError();
  }
}
