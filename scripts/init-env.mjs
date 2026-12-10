// Створює .env із .env.example з випадковими ключами шифрування.
// Викликається лаунчерами start.sh / start.bat при першому запуску,
// якщо файл .env ще не існує. Наявний .env ніколи не перезаписується.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env");
const examplePath = path.join(root, ".env.example");

if (fs.existsSync(envPath)) {
  console.log(".env вже існує — пропускаємо генерацію.");
  process.exit(0);
}
if (!fs.existsSync(examplePath)) {
  console.error("Помилка: не знайдено .env.example, неможливо створити .env.");
  process.exit(1);
}

let content = fs.readFileSync(examplePath, "utf8");
content = content.replace(
  /^DATA_ENCRYPTION_KEY=.*$/m,
  `DATA_ENCRYPTION_KEY="${crypto.randomBytes(32).toString("hex")}"`,
);
content = content.replace(
  /^SESSION_SECRET=.*$/m,
  `SESSION_SECRET="${crypto.randomBytes(32).toString("hex")}"`,
);
content +=
  '\n# Початковий пароль власника (змініть його в розділі «Налаштування» після першого входу)\nOWNER_INITIAL_PASSWORD="admin1234"\n';

fs.writeFileSync(envPath, content, "utf8");
console.log("Створено .env з випадковими ключами шифрування.");
