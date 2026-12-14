// Точка входу HTTP-сервера: запуск і коректне завершення за SIGINT / SIGTERM
import { createApp } from "./http/app.js";
import { config } from "./config.js";
import { logger } from "./utils/logger.js";
import { flushAudit } from "./events/auditLog.js";

const app = createApp();
const server = app.listen(config.port, config.host, (err) => {
  if (err) {
    // Express 5: помилка запуску (наприклад, EADDRINUSE) передається в колбек
    logger.error(`Не вдалося запустити сервер: ${err.message}`);
    process.exit(1);
  }
  console.log(`Сервер: http://${config.host}:${config.port}/api  документація: /api/docs`);
});

let closing = false;
function shutdown(signal) {
  if (closing) return;
  closing = true;
  console.log(`\n${signal}: завершення роботи, очікуємо активні запити...`);
  // Не приймаємо нових з'єднань; активні запити завершуються
  server.close(async (err) => {
    await Promise.all([flushAudit(), logger.flush()]);
    process.exit(err ? 1 : 0);
  });
  server.closeIdleConnections();
  // Аварійне завершення, якщо запит «завис»
  setTimeout(() => {
    logger.error("Активні запити не завершилися за 10 с – примусове завершення");
    process.exit(1);
  }, 10_000).unref();
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
