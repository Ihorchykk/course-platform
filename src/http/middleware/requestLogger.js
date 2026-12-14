// Журнал запитів: метод, шлях, статус, тривалість (після завершення відповіді)
import { logger } from "../../utils/logger.js";

export function requestLogger(req, res, next) {
  const started = process.hrtime.bigint();
  res.on("finish", () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    const level = res.statusCode >= 500 ? "error" : "info";
    logger[level](`${req.method} ${req.originalUrl} ${res.statusCode} ${ms.toFixed(1)} мс`,
      { requestId: req.id, userId: req.user?.id });
  });
  next();
}
