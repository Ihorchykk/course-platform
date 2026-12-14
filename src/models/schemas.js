// Опис сутностей предметної області та перевірка даних
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// #region schemas
// Правила полів: type (string | integer | date), required, min, max,
// pattern, unique, ref (зовнішній ключ), nullable
export const schemas = {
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
// #endregion

export const ENTITIES = Object.keys(schemas);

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

// #region check-value
function checkValue(value, rule) {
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
      if (rule.min !== undefined && value < rule.min) return `не менше ${rule.min}`;
      if (rule.max !== undefined && value > rule.max) return `не більше ${rule.max}`;
      return null;
    case "date": {
      const date = new Date(`${value}T00:00:00Z`);
      const valid = typeof value === "string" && DATE.test(value)
        && !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
      return valid ? null : "очікується дата у форматі YYYY-MM-DD";
    }
    default:
      return `невідомий тип ${rule.type}`;
  }
}
// #endregion

// Аргументи командного рядка – завжди рядки: перетворюємо за типом поля
export function coerce(entity, raw) {
  const schema = schemas[entity] ?? {};
  const result = {};
  for (const [field, value] of Object.entries(raw)) {
    if (value === "null") {
      result[field] = null;
    } else if (schema[field]?.type === "integer" && /^-?\d+$/.test(value)) {
      result[field] = Number(value);
    } else {
      result[field] = value;
    }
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
