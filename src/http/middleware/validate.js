// Проміжний обробник валідації: перевіряє задані частини запиту (params, query, body)
// і зберігає перетворені значення в req.valid; помилки всіх частин – одним переліком
import { BadRequestError } from "../../utils/errors.js";

export function validate(shape) {
  return (req, _res, next) => {
    const valid = {};
    const errors = [];
    for (const [part, schema] of Object.entries(shape)) {
      const result = schema.safeParse(req[part] ?? {});
      if (result.success) {
        valid[part] = result.data;
        continue;
      }
      for (const issue of result.error.issues) {
        const keys = issue.code === "unrecognized_keys" ? issue.keys : [null];
        for (const key of keys) {
          const where = [part, ...issue.path, ...(key ? [key] : [])].join(".");
          errors.push(`${where}: ${issue.message}`);
        }
      }
    }
    if (errors.length > 0) {
      next(new BadRequestError(errors));
      return;
    }
    req.valid = valid;
    next();
  };
}
