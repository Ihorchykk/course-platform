// Бізнес-логіка: CRUD для будь-якої сутності, правила цілісності, статистика.
// Сервіс не знає про термінал: його без змін використає REST API у ЛР3
import { readAll, writeAll } from "../storage/jsonStore.js";
import { schemas, validate, normalize } from "../models/schemas.js";
import {
  UsageError, ValidationError, NotFoundError, ConflictError,
} from "../utils/errors.js";
import { logger } from "../utils/logger.js";

function assertEntity(entity) {
  if (!Object.hasOwn(schemas, entity)) {
    const known = Object.keys(schemas).join(", ");
    throw new UsageError(`Невідома сутність "${entity}". Доступні: ${known}`);
  }
}

// #region list
export async function list(entity, options = {}) {
  assertEntity(entity);
  const { filter = {}, sort, order = "asc", page = 1, pageSize = 10 } = options;
  let items = (await readAll(entity)).filter((item) => matches(item, filter));
  if (sort) items = items.toSorted(compareBy(sort, order));
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
}

// Рядки порівнюються за входженням без урахування регістру, інші значення – точно
function matches(item, filter) {
  return Object.entries(filter).every(([field, expected]) => {
    const actual = item[field];
    if (typeof actual === "string") {
      return actual.toLowerCase().includes(String(expected).toLowerCase());
    }
    return String(actual) === String(expected);
  });
}

function compareBy(field, order) {
  const direction = order === "desc" ? -1 : 1;
  return (a, b) => {
    const x = a[field];
    const y = b[field];
    if (x === y) return 0;
    if (x === null || x === undefined) return 1; // порожні значення – в кінець
    if (y === null || y === undefined) return -1;
    const result = typeof x === "number" && typeof y === "number"
      ? x - y
      : String(x).localeCompare(String(y), "uk");
    return result * direction;
  };
}
// #endregion

export async function getById(entity, id) {
  assertEntity(entity);
  const item = (await readAll(entity)).find((x) => x.id === id);
  if (!item) throw new NotFoundError(entity, id);
  return item;
}

// #region create
export async function create(entity, data) {
  assertEntity(entity);
  const errors = validate(entity, data);
  if (errors.length > 0) throw new ValidationError(errors);

  const items = await readAll(entity);
  const fields = normalize(entity, data);
  await checkRules(entity, fields, items);

  const id = items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  const record = { id, ...fields };
  items.push(record);
  await writeAll(entity, items);
  logger.info(`${entity}: створено запис id=${id}`);
  return record;
}
// #endregion

export async function update(entity, id, patch) {
  assertEntity(entity);
  if ("id" in patch) throw new ValidationError(["id: поле змінювати не можна"]);
  const errors = validate(entity, patch, { partial: true });
  if (errors.length > 0) throw new ValidationError(errors);

  const items = await readAll(entity);
  const index = items.findIndex((x) => x.id === id);
  if (index === -1) throw new NotFoundError(entity, id);

  const updated = { ...items[index], ...patch };
  await checkRules(entity, updated, items, id);
  items[index] = updated;
  await writeAll(entity, items);
  logger.info(`${entity}: оновлено запис id=${id}`);
  return updated;
}

export async function remove(entity, id) {
  assertEntity(entity);
  const items = await readAll(entity);
  const index = items.findIndex((x) => x.id === id);
  if (index === -1) throw new NotFoundError(entity, id);

  const dependents = await findDependents(entity, id);
  if (dependents.length > 0) {
    throw new ConflictError(`Неможливо видалити ${entity} id=${id}: є залежні записи`,
      dependents);
  }
  const [removed] = items.splice(index, 1);
  await writeAll(entity, items);
  logger.info(`${entity}: видалено запис id=${id}`);
  return removed;
}

// #region rules
// Правила цілісності: унікальність, зовнішні ключі, місця на курсі
async function checkRules(entity, record, items, currentId = null) {
  const errors = [];
  for (const [field, rule] of Object.entries(schemas[entity])) {
    const value = record[field];
    if (value === undefined || value === null) continue;
    if (rule.unique) {
      const taken = items.some((x) => x.id !== currentId
        && String(x[field]).toLowerCase() === String(value).toLowerCase());
      if (taken) errors.push(`${field}: значення "${value}" вже існує`);
    }
    if (rule.ref) {
      const exists = (await readAll(rule.ref)).some((x) => x.id === value);
      if (!exists) errors.push(`${field}: у ${rule.ref} немає запису з id=${value}`);
    }
  }

  if (entity === "enrollments" && errors.length === 0) {
    const others = items.filter((e) => e.id !== currentId);
    const duplicate = others.some((e) =>
      e.studentId === record.studentId && e.courseId === record.courseId);
    if (duplicate) errors.push("студент уже записаний на цей курс");

    const course = await getById("courses", record.courseId);
    const taken = others.filter((e) => e.courseId === record.courseId).length;
    if (taken >= course.maxStudents) {
      errors.push(`курс ${course.code} заповнений: ${taken}/${course.maxStudents}`);
    }
  }
  if (errors.length > 0) throw new ValidationError(errors);
}
// #endregion

// Шукає записи інших сутностей, що посилаються на цей запис
async function findDependents(entity, id) {
  const result = [];
  for (const [other, schema] of Object.entries(schemas)) {
    for (const [field, rule] of Object.entries(schema)) {
      if (rule.ref !== entity) continue;
      const count = (await readAll(other)).filter((x) => x[field] === id).length;
      if (count > 0) result.push(`${other}.${field}: записів – ${count}`);
    }
  }
  return result;
}

export async function stats() {
  const [teachers, courses, students, enrollments] = await Promise.all(
    ["teachers", "courses", "students", "enrollments"].map((e) => readAll(e)),
  );
  const average = (values) => (values.length === 0
    ? null
    : Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(1)));
  const gradesOf = (records) => records.map((e) => e.grade).filter(Number.isFinite);

  const perCourse = courses
    .map((course) => {
      const records = enrollments.filter((e) => e.courseId === course.id);
      return {
        code: course.code,
        enrolled: records.length,
        capacity: course.maxStudents,
        loadPct: Math.round((records.length / course.maxStudents) * 100),
        avgGrade: average(gradesOf(records)),
      };
    })
    .toSorted((a, b) => b.enrolled - a.enrolled);

  return {
    counts: {
      teachers: teachers.length,
      courses: courses.length,
      students: students.length,
      enrollments: enrollments.length,
    },
    avgCredits: average(courses.map((c) => c.credits)),
    avgGrade: average(gradesOf(enrollments)),
    perCourse,
  };
}
