// Типовий маршрутизатор ресурсу: GET/POST колекції, GET/PUT/PATCH/DELETE елемента
import { Router } from "express";
import { entityController } from "../controllers/entityController.js";
import { validate } from "../middleware/validate.js";
import { bodySchema, idParams, listQuery } from "../schemas.js";

// guards – проміжні обробники авторизації для кожної операції (ЛР4)
export function entityRouter(entity, guards = {}) {
  const router = Router();
  const controller = entityController(entity);
  const byId = { params: idParams };
  const pass = (_req, _res, next) => next();
  const g = (op) => guards[op] ?? guards.default ?? pass;

  router.get("/", g("read"), validate({ query: listQuery(entity) }), controller.list);
  router.post("/", g("create"), validate({ body: bodySchema(entity) }), controller.create);
  router.get("/:id", g("read"), validate(byId), controller.get);
  router.put("/:id", g("update"), validate({ ...byId, body: bodySchema(entity) }),
    controller.update({ replace: true }));
  const patchBody = bodySchema(entity, { partial: true });
  router.patch("/:id", g("update"), validate({ ...byId, body: patchBody }), controller.update());
  router.delete("/:id", g("remove"), validate(byId), controller.remove);
  return router;
}
