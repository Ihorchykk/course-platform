// Бізнес-логіка: CRUD для будь-якої сутності, правила цілісності, статистика.
// Сервіс не знає про термінал: його без змін використає REST API у ЛР3
import { readAll, writeAll } from "../storage/jsonStore.js";
import { schemas, validate, normalize } from "../models/schemas.js";
import {
  UsageError, ValidationError, NotFoundError, ConflictError,
} from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { bus, EVENTS } from "../events/bus.js";
import { withLock } from "../utils/mutex.js";

// Усі зміни JSON-сховища виконуються послідовно під одним ключем (ЛР3, п. 3.6):
// операція видалення з каскадом і запис на курс читають кілька файлів одночасно
const LOCK = "json-store";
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

// Усі записи сутності (експорт, звіти)
export async function all(entity) {
  assertEntity(entity);
  return readAll(entity);
}

// Знімок усіх колекцій одним читанням (звіти ЛР2)
export async function snapshot() {
  const [teachers, courses, students, enrollments] = await Promise.all(
    ["teachers", "courses", "students", "enrollments"].map((e) => readAll(e)),
  );
  return { teachers, courses, students, enrollments };
}

export async function getById(entity, id) {
  assertEntity(entity);
  const item = (await readAll(entity)).find((x) => x.id === id);
  if (!item) throw new NotFoundError(entity, id);
  return item;
}

// #region create
export function create(entity, data) {
  return withLock(LOCK, () => createUnlocked(entity, data));
}

async function createUnlocked(entity, data) {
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
  bus.emit(EVENTS.CREATED, { entity, record });
  return record;
}
// #endregion

// options.replace – повна заміна (PUT): відсутні необов'язкові поля видаляються;
// options.precondition(current) – перевірка всередині блокування (If-Match, права доступу)
export function update(entity, id, patch, options = {}) {
  return withLock(LOCK, () => updateUnlocked(entity, id, patch, options));
}

async function updateUnlocked(entity, id, patch, { replace = false, precondition } = {}) {
  assertEntity(entity);
  if ("id" in patch) throw new ValidationError(["id: поле змінювати не можна"]);
  const errors = validate(entity, patch, { partial: !replace });
  if (errors.length > 0) throw new ValidationError(errors);

  const items = await readAll(entity);
  const index = items.findIndex((x) => x.id === id);
  if (index === -1) throw new NotFoundError(entity, id);

  const before = items[index];
  await precondition?.(before);
  const updated = replace ? { id, ...normalize(entity, patch) } : { ...before, ...patch };
  await checkRules(entity, updated, items, id);
  items[index] = updated;
  await writeAll(entity, items);
  logger.change(`${entity}: оновлено запис id=${id}`, { fields: Object.keys(patch) });
  bus.emit(EVENTS.UPDATED, { entity, before, record: updated });
  return updated;
}

// #region remove
// cascade: true – разом зі студентом або курсом видаляються пов'язані enrollments
// (ЛР1, завдання 8). Викладача з курсами видалити не можна навіть каскадно
export function remove(entity, id, { cascade = false, precondition } = {}) {
  return withLock(LOCK, () => removeUnlocked(entity, id, { cascade, precondition }));
}

async function removeUnlocked(entity, id, { cascade = false, precondition } = {}) {
  assertEntity(entity);
  const items = await readAll(entity);
  const index = items.findIndex((x) => x.id === id);
  if (index === -1) throw new NotFoundError(entity, id);
  await precondition?.(items[index]);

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
      for (const row of rows.filter((r) => r[field] === id)) {
        bus.emit(EVENTS.REMOVED, { entity: other, record: row, cascade: true });
      }
      logger.change(`${other}: каскадно видалено ${rows.length - kept.length} записів`,
        { reason: `${entity} id=${id}` });
    }
  }
  const [removed] = items.splice(index, 1);
  await writeAll(entity, items);
  logger.change(`${entity}: видалено запис id=${id}`);
  bus.emit(EVENTS.REMOVED, { entity, record: removed });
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

// #region create-many
// Пакетне створення (ЛР2, імпорт). Індекси Set/Map будуються один раз, тому перевірка
// n рядків має складність O(n), а не O(n²), як при поелементному виклику create().
// rows: [{ line, data }] – дані вже пройшли перевірку схемою.
// Повертає { created, rejected: [{ line, errors }] }; dryRun – нічого не записує
export function createMany(entity, rows, { dryRun = false } = {}) {
  return withLock(LOCK, () => createManyUnlocked(entity, rows, { dryRun }));
}

async function createManyUnlocked(entity, rows, { dryRun = false } = {}) {
  assertEntity(entity);
  const schema = schemas[entity];
  const items = await readAll(entity);
  let nextId = items.reduce((max, item) => Math.max(max, item.id), 0) + 1;

  const uniques = new Map(); // поле -> Set значень у нижньому регістрі
  const refs = new Map(); // поле -> Set наявних id
  for (const [field, rule] of Object.entries(schema)) {
    if (rule.unique) {
      uniques.set(field, new Set(items.map((x) => String(x[field]).toLowerCase())));
    }
    if (rule.ref) refs.set(field, new Set((await readAll(rule.ref)).map((x) => x.id)));
  }
  let pairs = null; // "studentId:courseId"
  let taken = null; // courseId -> кількість записів
  let capacity = null; // courseId -> maxStudents
  if (entity === "enrollments") {
    pairs = new Set(items.map((e) => `${e.studentId}:${e.courseId}`));
    taken = new Map();
    for (const e of items) taken.set(e.courseId, (taken.get(e.courseId) ?? 0) + 1);
    capacity = new Map((await readAll("courses")).map((c) => [c.id, c.maxStudents]));
  }

  const created = [];
  const rejected = [];
  for (const { line, data } of rows) {
    const fields = normalize(entity, data);
    const errors = [];
    for (const [field, set] of uniques) {
      const value = fields[field];
      if (value != null && set.has(String(value).toLowerCase())) {
        errors.push(`${field}: значення "${value}" вже існує`);
      }
    }
    for (const [field, set] of refs) {
      const value = fields[field];
      if (value != null && !set.has(value)) {
        errors.push(`${field}: у ${schema[field].ref} немає запису з id=${value}`);
      }
    }
    if (pairs && errors.length === 0) {
      const key = `${fields.studentId}:${fields.courseId}`;
      if (pairs.has(key)) errors.push("студент уже записаний на цей курс");
      const count = taken.get(fields.courseId) ?? 0;
      if (count >= capacity.get(fields.courseId)) {
        errors.push(`курс id=${fields.courseId} заповнений: ${count}/${capacity.get(fields.courseId)}`);
      }
    }
    if (errors.length > 0) {
      rejected.push({ line, errors });
      continue;
    }
    // Оновлюємо індекси, щоб дублікати всередині самого файлу теж відхилялися
    for (const [field, set] of uniques) {
      if (fields[field] != null) set.add(String(fields[field]).toLowerCase());
    }
    if (pairs) {
      pairs.add(`${fields.studentId}:${fields.courseId}`);
      taken.set(fields.courseId, (taken.get(fields.courseId) ?? 0) + 1);
    }
    const record = { id: nextId, ...fields };
    nextId += 1;
    created.push(record);
  }
  if (!dryRun && created.length > 0) {
    await writeAll(entity, [...items, ...created]);
    logger.change(`${entity}: імпортовано записів – ${created.length}`);
  }
  return { created: created.length, rejected };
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

// #region course-grades
// Варіант 3, ЛР3 завдання 6: статистика оцінок курсу (GET /courses/{id}/grades)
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

export async function courseGrades(courseId) {
  const course = await getById("courses", courseId); // 404, якщо курсу немає
  const records = (await readAll("enrollments")).filter((e) => e.courseId === courseId);
  return gradeStats(course, records);
}
// #endregion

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
  return computeStats(await snapshot());
}
// #endregion
