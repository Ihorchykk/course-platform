// Фабрика застосунку Express: тест отримує екземпляр без запуску мережевого сервера
import { existsSync } from "node:fs";
import express from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import swaggerUi from "swagger-ui-express";
import { config } from "../config.js";
import { requestId } from "./middleware/requestId.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { notFound, errorHandler } from "./middleware/errorHandler.js";
import { apiRouter } from "./routes/index.js";
import { buildOpenApi } from "./openapi.js";
import { TooManyRequestsError } from "../utils/errors.js";

export function createApp() {
  const app = express();
  const openapi = buildOpenApi();
  app.disable("x-powered-by");

  app.use(requestId); // X-Request-Id для кожного запиту
  app.use(requestLogger); // метод, шлях, статус, тривалість
  app.use(helmet()); // захисні HTTP-заголовки
  app.use(cors({ origin: config.corsOrigins, exposedHeaders: ["Location", "ETag", "X-Request-Id"] }));
  app.use(express.json({ limit: "100kb" })); // розбір JSON з обмеженням розміру
  app.use("/api", rateLimit({ // обмеження частоти запитів з однієї адреси
    windowMs: 60_000,
    limit: config.rateLimit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new TooManyRequestsError()),
  }));

  app.get("/api/openapi.json", (_req, res) => res.json(openapi));
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openapi));
  app.use("/api", apiRouter());

  // Зібраний клієнт (npm run client:build): клієнт і API за однією адресою
  if (existsSync(config.staticDir)) {
    app.use(express.static(config.staticDir, { index: "index.html", maxAge: "1h" }));
  }

  app.use(notFound); // 404 для невідомих маршрутів
  app.use(errorHandler); // єдиний формат відповідей про помилки
  return app;
}
