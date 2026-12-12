import { describe, expect, it } from "vitest";
import {
  assertDeclaredBodySize,
  BodyTooLargeError,
  InvalidJsonBodyError,
  isDeclaredBodyTooLarge,
  readJsonBody,
} from "@/lib/http";

function requestWithStream(chunks: string[], headers: HeadersInit = {}) {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new TextEncoder().encode(chunk));
      }
      controller.close();
    },
  });
  return new Request("http://localhost/api/x", {
    method: "POST",
    headers,
    body: stream,
    duplex: "half",
  } as unknown as RequestInit);
}

describe("SEC: читання тіла запиту з лімітом", () => {
  it("парсить коректний JSON", async () => {
    const request = new Request("http://localhost/api/x", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ok: true, count: 2 }),
    });
    await expect(readJsonBody(request, 4096)).resolves.toEqual({
      ok: true,
      count: 2,
    });
  });

  it("заявлений розмір понад ліміт відмовляє без читання потоку", () => {
    const headers = new Headers({ "content-length": String(4096) });

    expect(isDeclaredBodyTooLarge(headers, 4096)).toBe(false);
    expect(isDeclaredBodyTooLarge(headers, 1024)).toBe(true);
    expect(() => assertDeclaredBodySize(headers, 1024)).toThrow(
      BodyTooLargeError
    );
    expect(isDeclaredBodyTooLarge(new Headers(), 1024)).toBe(false);
  });

  it("відхиляє тіло, що перевищило ліміт без content-length", async () => {
    const request = requestWithStream(["a".repeat(64), "b".repeat(64)]);
    await expect(readJsonBody(request, 100)).rejects.toBeInstanceOf(
      BodyTooLargeError
    );
  });

  it("повертає InvalidJsonBodyError для порожнього та непарситься-JSON тіла", async () => {
    const empty = new Request("http://localhost/api/x", {
      method: "POST",
      body: "   ",
    });
    const broken = new Request("http://localhost/api/x", {
      method: "POST",
      body: "{not json",
    });
    await expect(readJsonBody(empty, 1024)).rejects.toBeInstanceOf(
      InvalidJsonBodyError
    );
    await expect(readJsonBody(broken, 1024)).rejects.toBeInstanceOf(
      InvalidJsonBodyError
    );
  });
});
