// Конфігурація застосунку: шляхи та параметри з файлу .env
import path from "node:path";

// Корінь проєкту – каталог на рівень вище за src
const root = path.resolve(import.meta.dirname, "..");

// Файл .env необов'язковий: якщо його немає, діють значення за замовчуванням
try {
  process.loadEnvFile(path.join(root, ".env"));
} catch (err) {
  if (err.code !== "ENOENT") throw err;
}

export const config = Object.freeze({
  root,
  dataDir: path.resolve(root, process.env.DATA_DIR ?? "data"),
  logLevel: process.env.LOG_LEVEL ?? "warn",
  pageSize: Number(process.env.PAGE_SIZE ?? 10),
});
