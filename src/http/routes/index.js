// Маршрути API: службові, ресурси сутностей і вкладений ресурс варіанта 3
import { Router } from "express";
import * as service from "../../services/entityService.js";
import { ENTITIES } from "../../models/schemas.js";
import { entityRouter } from "./entityRouter.js";
import { validate } from "../middleware/validate.js";
import { idParams } from "../schemas.js";
import { config } from "../../config.js";

export function apiRouter() {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({ status: "ok", uptime: Math.round(process.uptime()), time: new Date().toISOString() });
  });
  router.get("/stats", async (_req, res) => {
    res.json({ data: await service.stats() });
  });

  // Варіант 3, завдання 6: статистика оцінок курсу; 404, якщо курсу не існує
  router.get("/courses/:id/grades", validate({ params: idParams }), async (req, res) => {
    res.json({ data: await service.courseGrades(req.valid.params.id) });
  });

  for (const entity of ENTITIES) router.use(`/${entity}`, entityRouter(entity));

  // Тимчасовий маршрут для демонстрації відповіді 500 (завдання 4)
  if (config.enableTestRoutes) {
    router.get("/test/error", () => {
      throw new Error("Тестова внутрішня помилка: секретні деталі не мають потрапити клієнту");
    });
  }
  return router;
}
