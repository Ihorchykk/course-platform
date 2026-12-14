// Бізнес-логіка над базою даних SQLite (ЛР4). Публічний інтерфейс збігається з ЛР1–ЛР3,
// тому CLI, імпорт, звіти і HTTP-шар не змінюються.
// options.user – автентифікований користувач API ({ id, role, teacherId, studentId });
// без нього (CLI, скрипти) операція виконується з правами системи
import { db } from "../db/knex.js";
import { mapDbError } from "../db/dbErrors.js";
import { schemas, validate, normalize } from "../models/schemas.js";
import {
  UsageError, ValidationError, NotFoundError, ConflictError, ForbiddenError,
} from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { bus, EVENTS } from "../events/bus.js";
import { conditionsFromObject, parseSort } from "./query.js";

export function assertEntity(entity) {
  if (!Object.hasOwn(schemas, entity)) {
    const known = Object.keys(schemas).join(", ");
    throw new UsageError(`Невідома сутність "${entity}". Доступні: ${known}`);
  }
}

// #region mapping
// SQLite зберігає boolean як 0/1: перетворюємо за схемою моделі
const BOOL_FIELDS = Object.fromEntries(Object.entries(schemas).map(([entity, fields]) =>
  [entity, Object.entries(fields).filter(([, r]) => r.type === "boolean").map(([f]) => f)]));

export function fromRow(entity, row) {
  if (!row) return row;
  const result = { ...row };
  for (const field of BOOL_FIELDS[entity]) {
    if (result[field] !== null && result[field] !== undefined) result[field] = Boolean(result[field]);
  }
  return result;
}

function toRow(entity, record) {
  const result = { ...record };
  for (const field of BOOL_FIELDS[entity]) {
    if (typeof result[field] === "boolean") result[field] = result[field] ? 1 : 0;
  }
  return result;
}
// #endregion

// #region access
const isAdmin = (user) => !user || user.role === "admin";
const ARCHIVABLE = new Set(["courses", "enrollments"]);

// Варіант 3, ЛР4 завдання 8: архівні курси (і записи на них) бачить лише адміністратор.
// Студент бачить лише власні записи на курси
function scope(query, entity, user) {
  if (!isAdmin(user) && ARCHIVABLE.has(entity)) query.whereNull(`${entity}.archivedAt`);
  if (user?.role === "student" && entity === "enrollments") {
    query.where("enrollments.studentId", user.studentId ?? -1);
  }
  return query;
}

function denyArchived(entity, record, user) {
  if (ARCHIVABLE.has(entity) && record.archivedAt && !isAdmin(user)) {
    logger.warn("Спроба доступу до архівного запису", { entity, id: record.id, userId: user.id });
    throw new ForbiddenError("Архівні записи доступні лише адміністратору");
  }
  if (entity === "enrollments" && user?.role === "student" && record.studentId !== user.studentId) {
    logger.warn("Спроба доступу до чужого запису", { entity, id: record.id, userId: user.id });
    throw new ForbiddenError("Студент має доступ лише до власних записів");
  }
}
// #endregion

// #region list
const escapeLike = (text) => text.replace(/[\\%_]/g, (ch) => `\\${ch}`);

function applyCondition(query, entity, { field, op, value }) {
  const column = `${entity}.${field}`;
  const rule = schemas[entity][field] ?? (field === "archivedAt" ? { type: "date" } : { type: "integer" });
  if (value === null) {
    if (op === "=") query.whereNull(column); else query.whereNotNull(column);
    return;
  }
  const v = typeof value === "boolean" ? Number(value) : value;
  if (op === "~=") {
    query.whereRaw("ulower(??) LIKE ? ESCAPE '\\'", [column, `%${escapeLike(String(v).toLocaleLowerCase("uk"))}%`]);
  } else if ((op === "=" || op === "!=") && rule.type === "string") {
    query.whereRaw(`ulower(??) ${op === "=" ? "=" : "<>"} ?`, [column, String(v).toLocaleLowerCase("uk")]);
  } else {
    // оператор узято з білого списку parseCondition, значення – параметр запиту
    query.where(column, op === "!=" ? "<>" : op, v);
  }
}

export async function list(entity, options = {}) {
  assertEntity(entity);
  const {
    conditions = [], filter = {}, teacher, sort, order = "asc", page = 1, pageSize = 10, user,
  } = options;
  const query = scope(db(entity), entity, user);
  for (const c of [...conditions, ...conditionsFromObject(entity, filter)]) applyCondition(query, entity, c);

  if (teacher !== undefined) {
    if (entity !== "courses") throw new UsageError("--teacher застосовується лише до courses");
    // Варіант 3: курси викладача за частиною ПІБ (підзапит, параметризований)
    query.whereIn("teacherId", db("teachers").select("id")
      .whereRaw("ulower(fullName) LIKE ? ESCAPE '\\'", [`%${escapeLike(String(teacher).trim().toLocaleLowerCase("uk"))}%`]));
  }
  // Кількість записів – копією запиту до застосування LIMIT і OFFSET
  const [{ total }] = await query.clone().count({ total: "*" });
  // Імена полів сортування перевірено за схемою (parseSort): ідентифікатори не параметризуються
  for (const { field, dir } of parseSort(entity, sort, order)) {
    const type = schemas[entity][field]?.type;
    if (type === "string") query.orderByRaw(`uk_key(??) ${dir < 0 ? "DESC" : "ASC"}`, [field]);
    else query.orderBy(field, dir < 0 ? "desc" : "asc");
  }
  query.orderBy("id", "asc").limit(pageSize).offset((page - 1) * pageSize);
  const items = (await query).map((row) => fromRow(entity, row));
  return { items, total: Number(total), page, pageSize };
}
// #endregion

export async function all(entity) {
  assertEntity(entity);
  return (await db(entity).orderBy("id")).map((row) => fromRow(entity, row));
}

// Знімок активних (неархівних) даних для статистики і звітів
export async function snapshot() {
  const [teachers, courses, students, enrollments] = await Promise.all([
    db("teachers").orderBy("id"),
    db("courses").whereNull("archivedAt").orderBy("id"),
    db("students").orderBy("id"),
    db("enrollments").whereNull("archivedAt").orderBy("id"),
  ]);
  return {
    teachers,
    courses,
    students: students.map((s) => fromRow("students", s)),
    enrollments,
  };
}

export async function getById(entity, id, { user, trx = db } = {}) {
  assertEntity(entity);
  const record = fromRow(entity, await trx(entity).where({ id }).first());
  if (!record) throw new NotFoundError(entity, id);
  if (user) denyArchived(entity, record, user);
  return record;
}

// #region create
export async function create(entity, data, { user } = {}) {
  assertEntity(entity);
  const { id: _ignored, ...rest } = data;
  const errors = validate(entity, rest);
  if (errors.length > 0) throw new ValidationError(errors);
  const fields = normalize(entity, rest);
  let record;
  try {
    record = await db.transaction(async (trx) => {
      await checkRules(trx, entity, fields); // зрозумілі повідомлення для користувача
      // обмеження бази даних – остаточна перевірка
      const [id] = await trx(entity).insert(toRow(entity, fields));
      return getById(entity, id, { trx });
    });
  } catch (err) {
    throw mapDbError(err);
  }
  logger.change(`${entity}: створено запис id=${record.id}`, { userId: user?.id });
  bus.emit(EVENTS.CREATED, { entity, record, user }); // подія лише після фіксації транзакції
  return record;
}
// #endregion

export async function update(entity, id, patch, { replace = false, precondition, user } = {}) {
  assertEntity(entity);
  if ("id" in patch) throw new ValidationError(["id: поле змінювати не можна"]);
  const errors = validate(entity, patch, { partial: !replace });
  if (errors.length > 0) throw new ValidationError(errors);
  let before;
  let record;
  try {
    record = await db.transaction(async (trx) => {
      before = await getById(entity, id, { trx, user });
      await precondition?.(before, trx);
      const changes = replace
        ? Object.fromEntries(Object.keys(schemas[entity]).map((f) => [f, patch[f] ?? null]))
        : patch;
      await checkRules(trx, entity, { ...before, ...changes }, id);
      await trx(entity).where({ id }).update(toRow(entity, changes));
      return getById(entity, id, { trx });
    });
  } catch (err) {
    throw mapDbError(err);
  }
  logger.change(`${entity}: оновлено запис id=${id}`, { fields: Object.keys(patch), userId: user?.id });
  bus.emit(EVENTS.UPDATED, { entity, before, record, user });
  return record;
}

// #region remove
// courses – м'яке видалення (варіант 3): архівування курсу разом із записами.
// students з cascade – разом із записами на курси (ЛР1, завдання 8)
export async function remove(entity, id, { cascade = false, precondition, user } = {}) {
  assertEntity(entity);
  if (entity === "courses") return archiveCourse(id, { precondition, user });
  const report = { [entity]: 1 };
  let removed;
  try {
    removed = await db.transaction(async (trx) => {
      const current = await getById(entity, id, { trx, user });
      await precondition?.(current, trx);
      const dependents = await findDependents(trx, entity, id);
      if (dependents.length > 0) {
        const cascadable = cascade && dependents.every((d) => d.entity === "enrollments");
        if (!cascadable) {
          throw new ConflictError(`Неможливо видалити ${entity} id=${id}: є залежні записи`,
            dependents.map((d) => `${d.entity}.${d.field}: записів – ${d.count}`));
        }
        for (const { entity: other, field } of dependents) {
          report[other] = await trx(other).where(field, id).del();
        }
      }
      await trx(entity).where({ id }).del();
      return current;
    });
  } catch (err) {
    throw mapDbError(err);
  }
  logger.change(`${entity}: видалено запис id=${id}`, { report, userId: user?.id });
  bus.emit(EVENTS.REMOVED, { entity, record: removed, user });
  return { removed, report };
}
// #endregion

// #region archive
// Варіант 3, ЛР4 завдання 6: архівування курсу разом із записами – одна транзакція.
// failAfterEnrollments – штучна помилка на останньому кроці для перевірки атомарності
export async function archiveCourse(id, { precondition, user, failAfterEnrollments = false } = {}) {
  const now = new Date().toISOString();
  let result;
  try {
    result = await db.transaction(async (trx) => {
      const course = await getById("courses", id, { trx });
      await precondition?.(course, trx);
      if (course.archivedAt) throw new ConflictError(`Курс ${course.code} уже архівовано`);
      const enrollments = await trx("enrollments")
        .where({ courseId: id }).whereNull("archivedAt").update({ archivedAt: now });
      if (failAfterEnrollments) throw new Error("Штучна помилка після архівування записів");
      await trx("courses").where({ id }).update({ archivedAt: now });
      return { removed: { ...course, archivedAt: now }, report: { courses: 1, enrollments } };
    });
  } catch (err) {
    throw mapDbError(err);
  }
  logger.change(`courses: архівовано id=${id} разом із записами (${result.report.enrollments})`,
    { userId: user?.id });
  bus.emit(EVENTS.REMOVED, { entity: "courses", record: result.removed, user, soft: true });
  return result;
}

export async function restoreCourse(id, { user } = {}) {
  const record = await db.transaction(async (trx) => {
    const course = await getById("courses", id, { trx });
    if (!course.archivedAt) throw new ConflictError(`Курс ${course.code} не архівовано`);
    await trx("enrollments").where({ courseId: id, archivedAt: course.archivedAt })
      .update({ archivedAt: null });
    await trx("courses").where({ id }).update({ archivedAt: null });
    return getById("courses", id, { trx });
  });
  logger.change(`courses: відновлено id=${id}`, { userId: user?.id });
  bus.emit(EVENTS.UPDATED, { entity: "courses", record, user });
  return record;
}
// #endregion

// #region rules
// Попередня перевірка правил формує зрозумілі повідомлення; обмеження БД – остаточний рубіж
async function checkRules(trx, entity, record, currentId = null) {
  const errors = [];
  for (const [field, rule] of Object.entries(schemas[entity])) {
    const value = record[field];
    if (value === undefined || value === null) continue;
    if (rule.unique) {
      const taken = await trx(entity).whereRaw("?? = ? COLLATE NOCASE", [field, value])
        .whereNot("id", currentId ?? -1).first("id");
      if (taken) errors.push(`${field}: значення "${value}" вже існує`);
    }
    if (rule.ref) {
      const exists = await trx(rule.ref).where({ id: value }).first("id");
      if (!exists) errors.push(`${field}: у ${rule.ref} немає запису з id=${value}`);
    }
  }
  if (entity === "enrollments" && errors.length === 0) {
    const duplicate = await trx("enrollments")
      .where({ studentId: record.studentId, courseId: record.courseId })
      .whereNot("id", currentId ?? -1).first("id");
    if (duplicate) errors.push("студент уже записаний на цей курс");
    const course = await trx("courses").where({ id: record.courseId }).first();
    if (course.archivedAt) errors.push(`курс ${course.code} архівовано: запис неможливий`);
    const [{ taken }] = await trx("enrollments").where({ courseId: record.courseId })
      .whereNot("id", currentId ?? -1).count({ taken: "*" });
    if (taken >= course.maxStudents) {
      errors.push(`курс ${course.code} заповнений: ${taken}/${course.maxStudents}`);
    }
  }
  if (errors.length > 0) throw new ValidationError(errors);
}
// #endregion

async function findDependents(trx, entity, id) {
  const result = [];
  for (const [other, schema] of Object.entries(schemas)) {
    for (const [field, rule] of Object.entries(schema)) {
      if (rule.ref !== entity) continue;
      const [{ count }] = await trx(other).where(field, id).count({ count: "*" });
      if (count > 0) result.push({ entity: other, field, count });
    }
  }
  return result;
}

// #region create-many
// Пакетний імпорт однією транзакцією з точкою збереження (SAVEPOINT) для кожного рядка:
// помилковий рядок відхиляється, решта фіксується разом. dryRun – транзакція скасовується
const DRY_RUN = Symbol("dry-run");

export async function createMany(entity, rows, { dryRun = false } = {}) {
  assertEntity(entity);
  const rejected = [];
  let created = 0;
  try {
    await db.transaction(async (trx) => {
      for (const { line, data } of rows) {
        const fields = normalize(entity, data);
        try {
          // вкладена транзакція Knex = SAVEPOINT; помилка скасовує лише цей рядок
          await trx.transaction(async (sp) => {
            await checkRules(sp, entity, fields);
            await sp(entity).insert(toRow(entity, fields));
          });
          created += 1;
        } catch (err) {
          const mapped = mapDbError(err);
          rejected.push({ line, errors: mapped.details?.length ? mapped.details : [mapped.message] });
        }
      }
      if (dryRun) throw DRY_RUN; // скасування всієї транзакції
    });
  } catch (err) {
    if (err !== DRY_RUN) throw mapDbError(err);
  }
  if (!dryRun && created > 0) logger.change(`${entity}: імпортовано записів – ${created}`);
  return { created, rejected };
}
// #endregion

// #region course-enrollment
// POST /courses/{id}/enrollments: адміністратор записує будь-якого студента,
// студент – лише себе (контроль доступу на рівні запису)
export async function enroll(courseId, studentId, { user } = {}) {
  const sid = user?.role === "student" ? user.studentId : studentId;
  if (user?.role === "student" && studentId !== undefined && studentId !== user.studentId) {
    logger.warn("Спроба записати іншого студента", { userId: user.id, studentId });
    throw new ForbiddenError("Студент може записати на курс лише себе");
  }
  if (sid === undefined || sid === null) throw new ValidationError(["studentId: обов'язкове поле"]);
  await getById("courses", courseId, { user }); // 404 / 403 для архівного курсу
  const today = new Date().toISOString().slice(0, 10);
  return create("enrollments", { studentId: sid, courseId, enrolledAt: today, grade: null }, { user });
}

// PATCH /enrollments/{id}/grade: викладач змінює оцінки лише на власних курсах
export async function setGrade(enrollmentId, grade, { user } = {}) {
  return update("enrollments", enrollmentId, { grade }, {
    user,
    // Запит виконується через trx: пул better-sqlite3 має одне з'єднання, і запит через db
    // очікував би на з'єднання, зайняте самою транзакцією
    precondition: async (enrollment, trx) => {
      if (user?.role !== "teacher") return;
      const course = await trx("courses").where({ id: enrollment.courseId }).first("teacherId");
      if (course.teacherId !== user.teacherId) {
        logger.warn("Спроба змінити оцінку на чужому курсі", { userId: user.id, enrollmentId });
        throw new ForbiddenError("Викладач змінює оцінки лише на власних курсах");
      }
    },
  });
}

// «Мої курси» студента: записи з даними курсів
export async function myCourses(user) {
  const rows = await db("enrollments as e")
    .join("courses as c", "c.id", "e.courseId")
    .join("teachers as t", "t.id", "c.teacherId")
    .where("e.studentId", user.studentId ?? -1)
    .whereNull("e.archivedAt").whereNull("c.archivedAt")
    .orderBy("e.enrolledAt", "desc")
    .select("e.id as enrollmentId", "e.enrolledAt", "e.grade", "c.id as courseId", "c.code",
      "c.title", "c.credits", "c.semester", "c.hours", "t.fullName as teacher");
  return rows;
}
// #endregion

// #region stats
export function average(values) {
  return values.length === 0
    ? null
    : Number((values.reduce((sum, v) => sum + v, 0) / values.length).toFixed(1));
}
const gradesOf = (records) => records.map((e) => e.grade).filter(Number.isFinite);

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
  return {
    counts: {
      teachers: teachers.length,
      courses: courses.length,
      students: students.length,
      enrollments: enrollments.length,
    },
    avgCredits: average(courses.map((c) => c.credits)),
    avgGrade: average(gradesOf(enrollments)),
    ungradedShare: {
      ungraded,
      total: enrollments.length,
      pct: enrollments.length === 0 ? 0 : Number(((ungraded / enrollments.length) * 100).toFixed(1)),
    },
    perCourse,
  };
}

export async function stats() {
  return computeStats(await snapshot());
}

export function gradeStats(course, records) {
  const grades = records.map((e) => e.grade).filter(Number.isFinite).toSorted((a, b) => a - b);
  const mid = Math.floor(grades.length / 2);
  const median = grades.length === 0
    ? null
    : grades.length % 2 ? grades[mid] : (grades[mid - 1] + grades[mid]) / 2;
  // Шкала ECTS: A 90–100, B 82–89, C 74–81, D 64–73, E 60–63, FX 35–59, F 0–34
  const scale = [["A", 90], ["B", 82], ["C", 74], ["D", 64], ["E", 60], ["FX", 35], ["F", 0]];
  const ects = Object.fromEntries(scale.map(([letter]) => [letter, 0]));
  for (const g of grades) ects[scale.find(([, min]) => g >= min)[0]] += 1;
  return {
    courseId: course.id,
    code: course.code,
    enrolled: records.length,
    graded: grades.length,
    ungraded: records.length - grades.length,
    avg: average(grades),
    min: grades[0] ?? null,
    max: grades.at(-1) ?? null,
    median,
    ects,
  };
}

// Варіант 3, ЛР3 завдання 6: GET /courses/{id}/grades
export async function courseGrades(courseId, { user } = {}) {
  const course = await getById("courses", courseId, { user });
  const records = await db("enrollments").where({ courseId }).whereNull("archivedAt");
  return gradeStats(course, records);
}
// #endregion
