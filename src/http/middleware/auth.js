// Автентифікація (токен доступу) та авторизація (роль) – ЛР4, п. 3.5
import { verifyAccessToken } from "../../auth/tokens.js";
import { UnauthorizedError, ForbiddenError } from "../../utils/errors.js";
import { logger } from "../../utils/logger.js";

export function authenticate(req, _res, next) {
  const [scheme, token] = (req.get("Authorization") ?? "").split(" ");
  if (scheme !== "Bearer" || !token) {
    next(new UnauthorizedError("Потрібен токен доступу в заголовку Authorization"));
    return;
  }
  try {
    req.user = verifyAccessToken(token);
    next();
  } catch {
    // причину (підпис, термін дії, видавець) клієнту не повідомляємо
    next(new UnauthorizedError("Токен доступу недійсний або прострочений"));
  }
}

export function authorize(...roles) {
  return (req, _res, next) => {
    if (req.user && roles.includes(req.user.role)) {
      next();
      return;
    }
    logger.warn("Доступ заборонено", {
      userId: req.user?.id, role: req.user?.role, method: req.method, path: req.originalUrl,
    });
    next(new ForbiddenError());
  };
}
