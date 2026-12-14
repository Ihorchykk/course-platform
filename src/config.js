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

const env = process.env;

export const config = Object.freeze({
  root,
  dataDir: path.resolve(root, env.DATA_DIR ?? "data"),
  logDir: path.resolve(root, env.LOG_DIR ?? "logs"),
  reportsDir: path.resolve(root, env.REPORTS_DIR ?? "reports"),
  logLevel: env.LOG_LEVEL ?? "warn",
  logFormat: env.LOG_FORMAT ?? "text",
  logToFile: env.LOG_TO_FILE !== "false" && env.NODE_ENV !== "test",
  pageSize: Number(env.PAGE_SIZE ?? 10),
});
