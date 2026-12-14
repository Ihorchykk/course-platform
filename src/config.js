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
  logToFile: env.LOG_TO_FILE ? env.LOG_TO_FILE === "true" : env.NODE_ENV !== "test",
  pageSize: Number(env.PAGE_SIZE ?? 10),
  // HTTP-сервер (ЛР3)
  host: env.HOST ?? "127.0.0.1",
  port: Number(env.PORT ?? 3000),
  corsOrigins: (env.CORS_ORIGINS ?? "http://localhost:5173")
    .split(",").map((s) => s.trim()).filter(Boolean),
  rateLimit: Number(env.RATE_LIMIT ?? 150), // варіант 3: 150 запитів за хвилину
  enableTestRoutes: env.ENABLE_TEST_ROUTES === "true",
  // База даних і безпека (ЛР4)
  dbFile: env.DB_FILE === ":memory:" ? ":memory:" : path.resolve(root, env.DB_FILE ?? "data/courses.db"),
  jwtSecret: env.JWT_SECRET ?? "",
  accessTokenTtl: env.ACCESS_TOKEN_TTL ?? "15m",
  refreshTokenDays: Number(env.REFRESH_TOKEN_DAYS ?? 7),
  bcryptRounds: Number(env.BCRYPT_ROUNDS ?? 12),
  seedPassword: env.SEED_PASSWORD ?? "",
  loginRateLimit: Number(env.LOGIN_RATE_LIMIT ?? 10),
  staticDir: path.resolve(root, env.STATIC_DIR ?? "client/dist"),
});
