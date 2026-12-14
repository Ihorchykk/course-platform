// Схеми zod, побудовані з декларативної моделі models/schemas.js (ЛР3, завдання 3).
// Повідомлення збігаються з повідомленнями функції validate() з ЛР1
import { z } from "zod";
import { schemas } from "../models/schemas.js";
import { DEFAULT_SORT, RANGE_FILTERS } from "../models/variant.js";

const REQUIRED = "обов'язкове поле";

// #region field
export function fieldSchema(rule, { item = false } = {}) {
  // відсутнє значення і значення неправильного типу отримують різні повідомлення
  const typeError = (expected) => (issue) =>
    (issue.input === undefined ? REQUIRED : expected);
  let schema;
  switch (rule.type) {
    case "string":
      schema = z.string({ error: typeError("очікується рядок") }).trim();
      if (rule.min !== undefined) schema = schema.min(rule.min, `мінімум ${rule.min} символи`);
      if (rule.max !== undefined) schema = schema.max(rule.max, `максимум ${rule.max} символів`);
      if (rule.pattern) schema = schema.regex(rule.pattern, "неправильний формат");
      break;
    case "integer":
    case "number":
      schema = rule.type === "integer"
        ? z.number({ error: typeError("очікується ціле число") }).int("очікується ціле число")
        : z.number({ error: typeError("очікується число") });
      if (rule.min !== undefined) schema = schema.min(rule.min, `не менше ${rule.min}`);
      if (rule.max !== undefined) schema = schema.max(rule.max, `не більше ${rule.max}`);
      break;
    case "boolean":
      schema = z.boolean({ error: typeError("очікується true або false") });
      break;
    case "enum":
      schema = z.enum(rule.values.map(String), {
        error: typeError(`допустимі значення: ${rule.values.join(", ")}`),
      });
      break;
    case "date":
      schema = z.iso.date({ error: typeError("очікується дата у форматі YYYY-MM-DD") });
      break;
    case "array": {
      schema = z.array(fieldSchema(rule.items, { item: true }), { error: typeError("очікується масив") });
      if (rule.min !== undefined) schema = schema.min(rule.min, `мінімум ${rule.min} елементи`);
      if (rule.max !== undefined) schema = schema.max(rule.max, `максимум ${rule.max} елементів`);
      if (rule.unique !== false) {
        schema = schema.refine((a) => new Set(a).size === a.length, "елементи масиву повторюються");
      }
      break;
    }
    default:
      throw new Error(`Тип ${rule.type} не підтримується`);
  }
  if (item) return schema;
  if (rule.nullable) schema = schema.nullable();
  return rule.required ? schema : schema.optional();
}
// #endregion

// #region body
// Тіло POST/PUT (усі обов'язкові поля) або PATCH (partial: будь-яка непорожня підмножина)
export function bodySchema(entity, { partial = false } = {}) {
  const shape = Object.fromEntries(
    Object.entries(schemas[entity]).map(([field, rule]) => [field, fieldSchema(rule)]),
  );
  const strict = z.strictObject(shape, { error: "тіло запиту містить невідомі поля" });
  if (!partial) return strict;
  return strict.partial().refine((value) => Object.keys(value).length > 0,
    "тіло запиту не містить жодного поля");
}
// #endregion

export const idParams = z.object({
  id: z.coerce.number({ error: "очікується ціле число" })
    .int("очікується ціле число").min(1, "не менше 1"),
});

// Значення фільтра з query-рядка (завжди рядок) -> тип поля
function queryValue(rule) {
  switch (rule.type) {
    case "integer":
      return z.union([z.literal("null"), z.coerce.number().int("очікується ціле число")]);
    case "number":
      return z.coerce.number({ error: "очікується число" });
    case "boolean":
      return z.enum(["true", "false"], { error: "очікується true або false" })
        .transform((v) => v === "true");
    default:
      return z.string();
  }
}

// #region list-query
// Параметри списку: page, limit, sort, фільтри за полями і діапазони <поле>_min/_max
export function listQuery(entity) {
  const fields = schemas[entity];
  const sortable = ["id", ...Object.keys(fields)];
  const shape = {
    page: z.coerce.number().int().min(1, "не менше 1").default(1),
    limit: z.coerce.number().int().min(1, "не менше 1").max(100, "не більше 100").default(10),
    sort: z.string().default(DEFAULT_SORT[entity] ?? "id").refine(
      (s) => s.split(",").every((p) => sortable.includes(p.trim().replace(/^[-+]/, ""))),
      `допустимі поля сортування: ${sortable.join(", ")}`,
    ),
  };
  for (const [field, rule] of Object.entries(fields)) {
    if (rule.type !== "array") shape[field] = queryValue(rule).optional();
  }
  // Діапазон для числових полів і дат; для варіанта 3 – grade_min, grade_max
  for (const field of RANGE_FILTERS[entity] ?? []) {
    const rule = fields[field];
    const bound = rule.type === "date" ? z.iso.date() : z.coerce.number({ error: "очікується число" });
    shape[`${field}_min`] = bound.optional();
    shape[`${field}_max`] = bound.optional();
  }
  if (entity === "courses") shape.teacher = z.string().min(1).optional(); // ЛР1, варіант 3
  return z.strictObject(shape, { error: "невідомий параметр запиту" });
}
// #endregion
