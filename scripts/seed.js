// Генератор тестових даних (ЛР1, завдання 13; варіант 3 – 80 студентів, seed 103):
//   node scripts/seed.js --count 80 --seed 103 [--out data]
// Перезаписує <out>/*.json. Однаковий seed дає однакові дані на будь-якому комп'ютері
import { parseArgs } from "node:util";
import { writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { validate } from "../src/models/schemas.js";
import { config } from "../src/config.js";

const { values } = parseArgs({
  options: {
    count: { type: "string", default: "80" },
    seed: { type: "string", default: "103" },
    out: { type: "string" },
  },
});
const outDir = values.out ? path.resolve(values.out) : config.dataDir;
const count = Number(values.count);
const seed = Number(values.seed);
if (!Number.isInteger(count) || count < 1 || !Number.isInteger(seed)) {
  console.error("--count і --seed мають бути цілими числами (count >= 1)");
  process.exit(2);
}

// Детермінований генератор псевдовипадкових чисел Mulberry32
function mulberry32(initial) {
  let state = initial >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const random = mulberry32(seed);
const int = (min, max) => min + Math.floor(random() * (max - min + 1));
const pick = (list) => list[int(0, list.length - 1)];

const teachers = [
  ["Коваленко Олена Петрівна", "o.kovalenko", "Кафедра програмної інженерії", "доцент"],
  ["Мельник Андрій Васильович", "a.melnyk", "Кафедра комп'ютерних наук", "професор"],
  ["Шевченко Ірина Олегівна", "i.shevchenko", "Кафедра програмної інженерії", "ст. викладач"],
  ["Бондар Максим Іванович", "m.bondar", "Кафедра кібербезпеки", "доцент"],
  ["Ткаченко Наталія Сергіївна", "n.tkachenko", "Кафедра комп'ютерних наук", "асистент"],
].map(([fullName, login, department, position], i) => ({
  id: i + 1, fullName, email: `${login}@univ.edu.ua`, department, position,
}));

const courses = [
  ["TRPP-301", "Технології розробки програмних платформ", 5, 5],
  ["DB-201", "Бази даних", 5, 3],
  ["WEB-202", "Веб-технології", 4, 4],
  ["OOP-102", "Об'єктно-орієнтоване програмування", 6, 2],
  ["SEC-401", "Безпека програмних систем", 4, 7],
  ["ALG-101", "Алгоритми і структури даних", 6, 1],
  ["OS-203", "Операційні системи", 4, 4],
  ["ML-402", "Машинне навчання", 5, 7],
  ["NET-302", "Комп'ютерні мережі", 4, 5],
  ["SE-303", "Інженерія програмного забезпечення", 5, 6],
].map(([code, title, credits, semester], i) => ({
  id: i + 1, code, title, credits, semester,
  teacherId: (i % teachers.length) + 1,
  maxStudents: int(30, 60),
  hours: credits * 30, // варіант 3: 1 кредит ЄКТС = 30 годин
}));

const surnames = ["Петренко", "Іваненко", "Сидоренко", "Гнатюк", "Бондаренко", "Литвин",
  "Мороз", "Кравчук", "Олійник", "Савченко", "Руденко", "Захарченко", "Поліщук", "Кузьменко"];
const names = ["Андрій", "Марія", "Олег", "Софія", "Дмитро", "Анна", "Владислав", "Юлія",
  "Тарас", "Катерина", "Богдан", "Ірина", "Максим", "Оксана"];
const groups = ["КН-31", "КН-32", "ІПЗ-21", "ІПЗ-31", "КБ-41"];

const students = Array.from({ length: count }, (_, i) => {
  const group = pick(groups);
  return {
    id: i + 1,
    fullName: `${pick(surnames)} ${pick(names)}`,
    email: `student${String(i + 1).padStart(4, "0")}@stud.univ.ua`,
    group,
    year: Number(group.split("-")[1][0]), // КН-31 -> 3 курс
    scholarship: random() < 0.35, // варіант 3
  };
});

const enrollments = [];
for (const student of students) {
  const chosen = new Set();
  const target = int(2, 5);
  while (chosen.size < target) chosen.add(pick(courses).id);
  for (const courseId of chosen) {
    const course = courses[courseId - 1];
    const taken = enrollments.filter((e) => e.courseId === courseId).length;
    if (taken >= course.maxStudents) continue;
    enrollments.push({
      id: enrollments.length + 1,
      studentId: student.id,
      courseId,
      enrolledAt: `2026-09-${String(int(1, 14)).padStart(2, "0")}`,
      grade: random() < 0.3 ? null : int(55, 100),
    });
  }
}

const dataset = { teachers, courses, students, enrollments };
for (const [entity, items] of Object.entries(dataset)) {
  for (const item of items) {
    const errors = validate(entity, item);
    if (errors.length > 0) throw new Error(`${entity} id=${item.id}: ${errors.join("; ")}`);
  }
}
// Записуємо з фіксованим форматуванням і виводимо SHA-256 кожного файлу:
// повторний запуск з тим самим seed має дати ті самі хеші
await mkdir(outDir, { recursive: true });
for (const [entity, items] of Object.entries(dataset)) {
  const text = `${JSON.stringify(items, null, 2)}\n`;
  await writeFile(path.join(outDir, `${entity}.json`), text, "utf8");
  const hash = createHash("sha256").update(text).digest("hex");
  console.log(`${entity.padEnd(12)} ${String(items.length).padStart(4)}  sha256 ${hash.slice(0, 16)}…`);
}
