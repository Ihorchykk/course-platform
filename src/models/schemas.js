// Опис сутностей предметної області та перевірка даних
import { VARIANT_FIELDS } from "./variant.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// #region schemas
// Правила полів:
//   type: string | integer | number | boolean | date | enum | array
//   required, min, max (для рядків – довжина, для чисел – значення, для масивів – кількість),
//   pattern, unique, ref (зовнішній ключ), nullable,
//   values (для enum), items (правило елемента масиву)
const base = {
  teachers: {
    fullName: { type: "string", required: true, min: 3, max: 100 },
    email: { type: "string", required: true, pattern: EMAIL, unique: true },
    department: { type: "string", required: true, min: 2, max: 100 },
    position: { type: "string", max: 50 },
  },
  courses: {
    code: {
      type: "string", required: true, unique: true, pattern: /^[A-Z]{2,6}-\d{3}$/,
    },
    title: { type: "string", required: true, min: 3, max: 150 },
    credits: { type: "integer", required: true, min: 1, max: 10 },
    semester: { type: "integer", required: true, min: 1, max: 8 },
    teacherId: { type: "integer", required: true, min: 1, ref: "teachers" },
    maxStudents: { type: "integer", required: true, min: 1, max: 500 },
  },
  students: {
    fullName: { type: "string", required: true, min: 3, max: 100 },
    email: { type: "string", required: true, pattern: EMAIL, unique: true },
    group: {
      type: "string", required: true, pattern: /^[А-ЯІЇЄҐA-Z]{2,4}-\d{2,3}$/u,
    },
    year: { type: "integer", required: true, min: 1, max: 6 },
  },
  enrollments: {
    studentId: { type: "integer", required: true, min: 1, ref: "students" },
    courseId: { type: "integer", required: true, min: 1, ref: "courses" },
    enrolledAt: { type: "date", required: true },
    grade: { type: "integer", min: 0, max: 100, nullable: true },
  },
};

// Поля індивідуального варіанта (табл. 8.1 ЛР1) додаються до базових схем
export const schemas = Object.fromEntries(
  Object.entries(base).map(([entity, fields]) =>
    [entity, { ...fields, ...(VARIANT_FIELDS[entity] ?? {}) }]),
);
// #endregion

export const ENTITIES = Object.keys(schemas);

// Службові поля, які заповнює сервер (не можна задати через add/update/API),
// але за ними можна фільтрувати і сортувати. Варіант 3, ЛР4: м'яке видалення
export const SYSTEM_FIELDS = {
  courses: { archivedAt: { type: "string", nullable: true } },
  enrollments: { archivedAt: { type: "string", nullable: true } },
};

// Усі поля, доступні для читання: id, поля моделі, службові поля
export const readableFields = (entity) =>
  ["id", ...Object.keys(schemas[entity]), ...Object.keys(SYSTEM_FIELDS[entity] ?? {})];

// #region validate
// Повертає масив повідомлень про помилки; порожній масив – дані коректні.
// partial: true – перевіряються лише передані поля (для оновлення)
export function validate(entity, data, { partial = false } = {}) {
  const schema = schemas[entity];
  const errors = [];
  for (const [field, rule] of Object.entries(schema)) {
    const value = data[field];
    if (value === undefined || value === "") {
      if (rule.required && !partial) errors.push(`${field}: обов'язкове поле`);
      continue;
    }
    if (value === null) {
      if (!rule.nullable) errors.push(`${field}: значення null не дозволене`);
      continue;
    }
    const error = checkValue(value, rule);
    if (error) errors.push(`${field}: ${error}`);
  }
  for (const field of Object.keys(data)) {
    if (field !== "id" && !Object.hasOwn(schema, field)) {
      errors.push(`${field}: невідоме поле`);
    }
  }
  return errors;
}
// #endregion

function checkRange(value, rule, unit = "") {
  if (rule.min !== undefined && value < rule.min) return `не менше ${rule.min}${unit}`;
  if (rule.max !== undefined && value > rule.max) return `не більше ${rule.max}${unit}`;
  return null;
}

export function isValidDate(value) {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

// #region check-value
export function checkValue(value, rule) {
  switch (rule.type) {
    case "string":
      if (typeof value !== "string") return "очікується рядок";
      if (rule.min !== undefined && value.length < rule.min) {
        return `мінімум ${rule.min} символи`;
      }
      if (rule.max !== undefined && value.length > rule.max) {
        return `максимум ${rule.max} символів`;
      }
      if (rule.pattern && !rule.pattern.test(value)) return "неправильний формат";
      return null;
    case "integer":
      if (!Number.isInteger(value)) return "очікується ціле число";
      return checkRange(value, rule);
    case "number":
      if (typeof value !== "number" || !Number.isFinite(value)) return "очікується число";
      return checkRange(value, rule);
    case "boolean":
      return typeof value === "boolean" ? null : "очікується true або false";
    case "enum":
      return rule.values.includes(value)
        ? null
        : `допустимі значення: ${rule.values.join(", ")}`;
    case "date": {
      if (!isValidDate(value)) return "очікується дата у форматі YYYY-MM-DD";
      if (rule.min && value < rule.min) return `не раніше ${rule.min}`;
      if (rule.max && value > rule.max) return `не пізніше ${rule.max}`;
      return null;
    }
    case "array": {
      if (!Array.isArray(value)) return "очікується масив";
      if (rule.min !== undefined && value.length < rule.min) {
        return `мінімум ${rule.min} елементи`;
      }
      if (rule.max !== undefined && value.length > rule.max) {
        return `максимум ${rule.max} елементів`;
      }
      if (rule.unique !== false && new Set(value).size !== value.length) {
        return "елементи масиву повторюються";
      }
      for (const [i, item] of value.entries()) {
        const error = checkValue(item, rule.items);
        if (error) return `елемент [${i}]: ${error}`;
      }
      return null;
    }
    default:
      return `невідомий тип ${rule.type}`;
  }
}
// #endregion

// Перетворює одне рядкове значення (аргумент CLI, клітинка CSV) за типом поля
export function coerceValue(value, rule) {
  if (typeof value !== "string" || !rule) return value;
  const text = value.trim();
  switch (rule.type) {
    case "integer":
      return /^-?\d+$/.test(text) ? Number(text) : value;
    case "number": {
      const normalized = text.replace(",", "."); // 4,5 -> 4.5
      return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : value;
    }
    case "boolean":
      if (/^(true|1|так|yes)$/i.test(text)) return true;
      if (/^(false|0|ні|no)$/i.test(text)) return false;
      return value;
    case "array":
      // "a,b,c" або JSON-масив '["a","b"]'
      if (text.startsWith("[")) {
        try { return JSON.parse(text); } catch { return value; }
      }
      return text === "" ? [] : text.split(/[,|]/).map((item) =>
        coerceValue(item.trim(), rule.items));
    case "enum":
      return rule.values.find((v) => String(v) === text) ?? value;
    default:
      return value;
  }
}

// Аргументи командного рядка – завжди рядки: перетворюємо за типом поля
export function coerce(entity, raw) {
  const schema = schemas[entity] ?? {};
  const result = {};
  for (const [field, value] of Object.entries(raw)) {
    if (value === "null") result[field] = null;
    else if (value === "" && schema[field]?.nullable) result[field] = null;
    else if (field === "id" && /^\d+$/.test(value)) result[field] = Number(value);
    else result[field] = coerceValue(value, schema[field]);
  }
  return result;
}

// Упорядковує поля за схемою і підставляє null для незаданих nullable-полів
export function normalize(entity, data) {
  const result = {};
  for (const [field, rule] of Object.entries(schemas[entity])) {
    if (data[field] !== undefined) result[field] = data[field];
    else if (rule.nullable) result[field] = null;
  }
  return result;
}
