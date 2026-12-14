// Фільтрація і сортування списків (ЛР1, завдання 6–7).
// Модуль не залежить від сховища: ті самі умови використовуються і в API (ЛР3)
import {
  schemas, SYSTEM_FIELDS, readableFields, coerceValue,
} from "../models/schemas.js";
import { UsageError } from "../utils/errors.js";

// Порядок важливий: двосимвольні оператори перевіряються раніше за односимвольні
const OPERATORS = [">=", "<=", "!=", "~=", ">", "<", "="];

function fieldRule(entity, field, option) {
  if (field === "id") return { type: "integer" };
  const rule = schemas[entity][field] ?? SYSTEM_FIELDS[entity]?.[field];
  if (!rule) {
    const known = readableFields(entity).join(", ");
    throw new UsageError(`--${option}: невідоме поле "${field}". Доступні: ${known}`);
  }
  return rule;
}

// "credits>=4" -> { field: "credits", op: ">=", value: 4 }
export function parseCondition(entity, text) {
  for (const op of OPERATORS) {
    const at = text.indexOf(op);
    if (at <= 0) continue;
    const field = text.slice(0, at).trim();
    const raw = text.slice(at + op.length).trim();
    const rule = fieldRule(entity, field, "where");
    const value = raw === "null" ? null : coerceValue(raw, rule);
    if (value === null && !["=", "!="].includes(op)) {
      throw new UsageError(`--where: null можна порівнювати лише через = або !=`);
    }
    return { field, op, value };
  }
  throw new UsageError(`--where: очікується поле<оператор>значення, отримано "${text}"`);
}

const lower = (v) => String(v).toLocaleLowerCase("uk");

// Одна умова для одного запису
function test(item, { field, op, value }) {
  const actual = item[field];
  if (value === null) {
    const isNull = actual === null || actual === undefined;
    return op === "=" ? isNull : !isNull;
  }
  if (op === "~=") return actual != null && lower(actual).includes(lower(value));
  if (op === "=" || op === "!=") {
    const equal = Array.isArray(actual)
      ? actual.map(String).includes(String(value)) // масив містить значення
      : actual != null && lower(actual) === lower(value);
    return op === "=" ? equal : !equal;
  }
  if (actual === null || actual === undefined) return false;
  const cmp = typeof actual === "number" && typeof value === "number"
    ? actual - value
    : String(actual).localeCompare(String(value), "uk");
  switch (op) {
    case ">": return cmp > 0;
    case ">=": return cmp >= 0;
    case "<": return cmp < 0;
    case "<=": return cmp <= 0;
    default: return false;
  }
}

// Усі умови поєднуються логічним «і»
export function matchesAll(item, conditions) {
  return conditions.every((condition) => test(item, condition));
}

// Об'єкт { поле: значення } (старий формат і query-рядок API) -> умови рівності
export function conditionsFromObject(entity, filter = {}) {
  return Object.entries(filter).map(([field, value]) => {
    const rule = fieldRule(entity, field, "where");
    const v = value === "null" || value === null ? null : coerceValue(String(value), rule);
    // рядкові поля – входження без урахування регістру, як в еталоні ЛР1
    const op = rule.type === "string" && v !== null ? "~=" : "=";
    return { field, op, value: v };
  });
}

// "semester,-credits" -> [{ field: "semester", dir: 1 }, { field: "credits", dir: -1 }]
export function parseSort(entity, spec, defaultOrder = "asc") {
  if (!spec) return [];
  return spec.split(",").map((part) => part.trim()).filter(Boolean).map((part) => {
    const desc = part.startsWith("-");
    const field = desc ? part.slice(1) : part;
    fieldRule(entity, field, "sort");
    const dir = desc || (defaultOrder === "desc" && !part.startsWith("+")) ? -1 : 1;
    return { field: field.replace(/^\+/, ""), dir };
  });
}

// Порівняння за кількома полями; рядки – за українською абеткою (Intl.Collator)
const collator = new Intl.Collator("uk", { sensitivity: "base", numeric: true });

export function compareBy(keys) {
  return (a, b) => {
    for (const { field, dir } of keys) {
      const x = a[field];
      const y = b[field];
      if (x === y) continue;
      if (x === null || x === undefined) return 1; // порожні значення – в кінець
      if (y === null || y === undefined) return -1;
      const result = typeof x === "number" && typeof y === "number"
        ? x - y
        : collator.compare(String(x), String(y));
      if (result !== 0) return result * dir;
    }
    return (a.id ?? 0) - (b.id ?? 0); // стабільний порядок
  };
}
