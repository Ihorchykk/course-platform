// Конфігурація автоматизованих тестів. Змінні середовища задаються до імпорту
// модулів застосунку: кожен файл тестів отримує власну базу в пам'яті
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.js"],
    environment: "node",
    env: {
      NODE_ENV: "test",
      DB_FILE: ":memory:",
      JWT_SECRET: "test-only-secret-0123456789abcdefghijklmnopqrstuvwxyz",
      SEED_PASSWORD: "Test-Password-2026",
      BCRYPT_ROUNDS: "4", // мінімальна вартість лише для швидкодії тестів
      LOG_LEVEL: "silent",
      LOG_TO_FILE: "false",
      RATE_LIMIT: "10000",
      LOGIN_RATE_LIMIT: "10000",
      DATA_DIR: "data",
    },
    coverage: {
      provider: "v8",
      include: ["src/**/*.js"],
      exclude: ["src/cli.js", "src/server.js", "src/commands/**"],
      reporter: ["text", "html", "json-summary"],
      thresholds: { lines: 80, branches: 72 }, // варіант 3, табл. 5.1
    },
  },
});
