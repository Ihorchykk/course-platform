// Наскрізні тести (ЛР5, завдання 11). Сервер з окремою базою запускається автоматично.
// Локально з уже встановленим Chrome: PW_CHROME_PATH=/usr/bin/google-chrome npm run test:e2e
import { defineConfig } from "@playwright/test";

const PORT = 3100;
const env = {
  PORT: String(PORT),
  DB_FILE: "data/e2e.db",
  JWT_SECRET: "e2e-only-secret-0123456789abcdefghijklmnopqrstuvwxyz",
  SEED_PASSWORD: "E2e-Password-2026",
  BCRYPT_ROUNDS: "4",
  LOG_LEVEL: "warn",
  LOG_TO_FILE: "false",
};

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    headless: true,
    launchOptions: process.env.PW_CHROME_PATH ? { executablePath: process.env.PW_CHROME_PATH } : {},
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npm run client:build && node scripts/db.js reset && node src/server.js",
    url: `http://127.0.0.1:${PORT}/api/health`,
    env,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
