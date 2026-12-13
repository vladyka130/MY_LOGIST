import path from "node:path";
import { rmSync } from "node:fs";

/** Прибирає одноразову копію демо-бази, створену в playwright.config.ts. */
export default function teardown() {
  const copy = process.env.E2E_DB_COPY;
  if (!copy) return;
  rmSync(path.dirname(copy), { recursive: true, force: true });
}
