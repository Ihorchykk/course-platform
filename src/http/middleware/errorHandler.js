// Відображення помилок на відповіді RFC 9457 (application/problem+json)
import { AppError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";

const STATUS_BY_CODE = {
  USAGE: 400,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PRECONDITION_FAILED: 412,
  VALIDATION: 422,
  RATE_LIMIT: 429,
};
const TITLES = {
  400: "Некоректний запит",
  401: "Потрібна автентифікація",
  403: "Доступ заборонено",
  404: "Ресурс не знайдено",
  409: "Конфлікт зі станом ресурсу",
  412: "Передумову не виконано",
  413: "Завеликий обсяг запиту",
  415: "Непідтримуваний тип вмісту",
  422: "Порушено правила предметної області",
  429: "Забагато запитів",
  500: "Внутрішня помилка сервера",
};

export function notFound(req, _res, next) {
  const message = `Маршрут ${req.method} ${req.originalUrl} не існує`;
  next(new AppError(message, { code: "NOT_FOUND" }));
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    next(err); // відповідь уже почала передаватися – закриває з'єднання Express
    return;
  }
  let status = 500;
  if (err instanceof AppError) status = STATUS_BY_CODE[err.code] ?? 500;
  else if (err.type === "entity.parse.failed") status = 400;
  else if (err.type === "entity.too.large") status = 413;
  else if (err.type === "encoding.unsupported" || err.status === 415) status = 415;

  if (status === 500) {
    logger.error("Необроблена помилка", {
      requestId: req.id, message: err.message, stack: err.stack,
    });
  }
  const kind = String(err instanceof AppError ? err.code : status).toLowerCase();
  const problem = {
    type: status === 500 ? "about:blank" : `/problems/${kind.replaceAll("_", "-")}`,
    title: TITLES[status],
    status,
    // деталі внутрішніх помилок клієнту не розкриваються
    detail: status === 500
      ? "Сталася непередбачена помилка"
      : (err instanceof AppError ? err.message : TITLES[status]),
    instance: req.originalUrl,
    requestId: req.id,
  };
  if (err.details?.length > 0) problem.errors = err.details;
  if (status === 401) res.set("WWW-Authenticate", 'Bearer realm="api"');
  res.status(status).type("application/problem+json").json(problem);
}
