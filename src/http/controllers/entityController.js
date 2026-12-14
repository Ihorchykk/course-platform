// Контролер ресурсу: перетворює HTTP-запит на виклик сервісу і формує відповідь
import * as service from "../../services/entityService.js";
import { schemas } from "../../models/schemas.js";
import { etagOf, checkIfMatch } from "../middleware/etag.js";

// Розділяє параметри query на пагінацію, сортування, фільтри рівності і діапазони
export function toListOptions(entity, query) {
  const { page, limit, sort, teacher, ...rest } = query;
  const filter = {};
  const conditions = [];
  for (const [key, value] of Object.entries(rest)) {
    if (value === undefined) continue;
    const range = key.match(/^(.+)_(min|max)$/);
    if (range && !Object.hasOwn(schemas[entity], key)) {
      conditions.push({ field: range[1], op: range[2] === "min" ? ">=" : "<=", value });
    } else {
      filter[key] = value;
    }
  }
  return { filter, conditions, teacher, sort, page, pageSize: limit };
}

export function entityController(entity) {
  return {
    async list(req, res) {
      const options = toListOptions(entity, req.valid.query);
      const result = await service.list(entity, { ...options, user: req.user });
      const pages = Math.max(1, Math.ceil(result.total / options.pageSize));
      res.json({
        data: result.items,
        meta: { total: result.total, page: options.page, limit: options.pageSize, pages },
      });
    },

    async get(req, res) {
      const record = await service.getById(entity, req.valid.params.id, { user: req.user });
      res.set("ETag", etagOf(record)).json({ data: record });
    },

    async create(req, res) {
      const record = await service.create(entity, req.valid.body, { user: req.user });
      res.status(201)
        .location(`${req.baseUrl}/${record.id}`)
        .set("ETag", etagOf(record))
        .json({ data: record });
    },

    // PATCH – часткова зміна; PUT – повна заміна (replace)
    update({ replace = false } = {}) {
      return async (req, res) => {
        const record = await service.update(entity, req.valid.params.id, req.valid.body, {
          replace,
          user: req.user,
          precondition: (current) => checkIfMatch(req, current),
        });
        res.set("ETag", etagOf(record)).json({ data: record });
      };
    },

    async remove(req, res) {
      await service.remove(entity, req.valid.params.id, {
        user: req.user,
        precondition: (current) => checkIfMatch(req, current),
      });
      res.status(204).end();
    },
  };
}
