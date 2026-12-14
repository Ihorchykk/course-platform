// Бізнес-логіка: CRUD для будь-якої сутності, правила цілісності, статистика.
// Сервіс не знає про термінал: його без змін використає REST API у ЛР3
import { readAll, writeAll } from "../storage/jsonStore.js";
import { schemas, validate, normalize } from "../models/schemas.js";
import {
  UsageError, ValidationError, NotFoundError, ConflictError,
} from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import {
  matchesAll, conditionsFromObject, parseSort, compareBy,
} from "./query.js";

export function assertEntity(entity) {
  if (!Object.hasOwn(schemas, entity)) {
    const known = Object.keys(schemas).join(", ");
    throw new UsageError(`Невідома сутність "${entity}". Доступні: ${known}`);
  }
}

// #region list
// options.conditions – умови [{ field, op, value }] (CLI --where),
// options.filter – об'єкт { поле: значення } (рівність / входження),
// options.teacher – фільтр варіанта 3: курси викладача за частиною ПІБ,
// options.sort – "semester,-credits", options.order – напрям для полів без знака
export async function list(entity, options = {}) {
  assertEntity(entity);
  const {
    conditions = [], filter = {}, teacher, sort, order = "asc", page = 1, pageSize = 10,
  } = options;
  const all = [...conditions, ...conditionsFromObject(entity, filter)];
  let items = (await readAll(entity)).filter((item) => matchesAll(item, all));

  if (teacher !== undefined) {
    if (entity !== "courses") throw new UsageError("--teacher застосовується лише до courses");
    const ids = await teacherIdsByName(teacher);
    items = items.filter((course) => ids.has(course.teacherId));
  }
  const keys = parseSort(entity, sort, order);
  if (keys.length > 0) items = items.toSorted(compareBy(keys));
  const start = (page - 1) * pageSize;
  return { items: items.slice(start, start + pageSize), total: items.length, page, pageSize };
}
// #endregion

// Варіант 3, ЛР1 завдання 6: id викладачів, у ПІБ яких є заданий фрагмент
async function teacherIdsByName(part) {
  const needle = String(part).trim().toLocaleLowerCase("uk");
  const teachers = await readAll("teachers");
  return new Set(teachers
    .filter((t) => t.fullName.toLocaleLowerCase("uk").includes(needle))
    .map((t) => t.id));
}

export async function getById(entity, id) {
  assertEntity(entity);
  const item = (await readAll(entity)).find((x) => x.id === id);
  if (!item) throw new NotFoundError(entity, id);
  return item;
}

// #region create
export async function create(entity, data) {
  assertEntity(entity);
  const { id: _ignored, ...rest } = data;
  const errors = validate(entity, rest);
  if (errors.length > 0) throw new ValidationError(errors);

  const items = await readAll(entity);
  const fields = normalize(entity, rest);
  await checkRules(entity, fields, items);

  const id = items.reduce((max, item) => Math.max(max, item.id), 0) + 1;
  const record = { id, ...fields };
  items.push(record);
  await writeAll(entity, items);
  logger.change(`${entity}: створено запис id=${id}`);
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
  logger.change(`${entity}: оновлено запис id=${id}`, { fields: Object.keys(patch) });
  return updated;
}

// #region remove
// cascade: true – разом зі студентом або курсом видаляються пов'язані enrollments
// (ЛР1, завдання 8). Викладача з курсами видалити не можна навіть каскадно
export async function remove(entity, id, { cascade = false } = {}) {
  assertEntity(entity);
  const items = await readAll(entity);
  const index = items.findIndex((x) => x.id === id);
  if (index === -1) throw new NotFoundError(entity, id);

  const report = { [entity]: 1 };
  const dependents = await findDependents(entity, id);
  if (dependents.length > 0) {
    const cascadable = cascade && dependents.every((d) => d.entity === "enrollments");
    if (!cascadable) {
      throw new ConflictError(`Неможливо видалити ${entity} id=${id}: є залежні записи`,
        dependents.map((d) => `${d.entity}.${d.field}: записів – ${d.count}`));
    }
    for (const { entity: other, field } of dependents) {
      const rows = await readAll(other);
      const kept = rows.filter((row) => row[field] !== id);
      report[other] = (report[other] ?? 0) + rows.length - kept.length;
      await writeAll(other, kept);
      logger.change(`${other}: каскадно видалено ${rows.length - kept.length} записів`,
        { reason: `${entity} id=${id}` });
    }
  }
  const [removed] = items.splice(index, 1);
  await writeAll(entity, items);
  logger.change(`${entity}: видалено запис id=${id}`);
  return { removed, report };
}
// #endregion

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
      if (count > 0) result.push({ entity: other, field, count });
    }
  }
  return result;
}

// #region stats
export function average(values) {
  return values.length === 0
    ? null
    : Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(1));
}
const gradesOf = (records) => records.map((e) => e.grade).filter(Number.isFinite);

// Обчислення статистики над уже прочитаними даними (використовується і в ЛР4)
export function computeStats({ teachers, courses, students, enrollments }) {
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
    .toSorted((a, b) => b.enrolled - a.enrolled || a.code.localeCompare(b.code));

  // Варіант 3, ЛР1 завдання 9: частка записів на курси без оцінки
  const ungraded = enrollments.filter((e) => e.grade === null || e.grade === undefined).length;
  const ungradedShare = {
    ungraded,
    total: enrollments.length,
    pct: enrollments.length === 0
      ? 0
      : Number(((ungraded / enrollments.length) * 100).toFixed(1)),
  };

  return {
    counts: {
      teachers: teachers.length,
      courses: courses.length,
      students: students.length,
      enrollments: enrollments.length,
    },
    avgCredits: average(courses.map((c) => c.credits)),
    avgGrade: average(gradesOf(enrollments)),
    ungradedShare,
    perCourse,
  };
}

export async function stats() {
  const [teachers, courses, students, enrollments] = await Promise.all(
    ["teachers", "courses", "students", "enrollments"].map((e) => readAll(e)),
  );
  return computeStats({ teachers, courses, students, enrollments });
}
// #endregion
