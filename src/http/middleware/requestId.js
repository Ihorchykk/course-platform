// Ідентифікатор запиту: приймаємо X-Request-Id клієнта (якщо коректний) або генеруємо
import { randomUUID } from "node:crypto";

export function requestId(req, res, next) {
  const incoming = req.get("X-Request-Id");
  req.id = incoming && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  res.set("X-Request-Id", req.id);
  next();
}
