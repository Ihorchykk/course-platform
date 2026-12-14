// Звіти (ЛР2, завдання 9–10). Дані читаються один раз, кожен звіт – чиста функція
// над знімком даних. Формати: md, csv, json. Звіти формуються з обмеженням
// паралельності (варіант 3 – не більше 2 одночасно) і тайм-аутом кожного звіту
import { writeFile, mkdir } from "node:fs/promises";
import { setImmediate as yieldToLoop } from "node:timers/promises";
import path from "node:path";
import * as service from "../services/entityService.js";
import { escapeCell } from "../csv/stringify.js";
import { createLimit } from "../utils/limit.js";
import { UsageError } from "../utils/errors.js";
import { config } from "../config.js";

export const REPORT_CONCURRENCY = 2; // варіант 3, табл. 2.2

const avg = service.average;

// #region definitions
export const REPORTS = {
  // Звіт за курсами: кількість записів, заповненість, середня оцінка
  courses: {
    title: "Звіт за курсами",
    columns: ["code", "title", "enrolled", "capacity", "loadPct", "avgGrade"],
    build({ courses, enrollments }) {
      return courses.map((c) => {
        const records = enrollments.filter((e) => e.courseId === c.id);
        return {
          code: c.code,
          title: c.title,
          enrolled: records.length,
          capacity: c.maxStudents,
          loadPct: Math.round((records.length / c.maxStudents) * 100),
          avgGrade: avg(records.map((e) => e.grade).filter(Number.isFinite)),
        };
      });
    },
  },
  // Звіт за групами: кількість студентів, записів і середня оцінка групи
  groups: {
    title: "Звіт за групами",
    columns: ["group", "students", "enrollments", "avgGrade"],
    build({ students, enrollments }) {
      const byGroup = Map.groupBy(students, (s) => s.group);
      return [...byGroup].map(([group, list]) => {
        const ids = new Set(list.map((s) => s.id));
        const records = enrollments.filter((e) => ids.has(e.studentId));
        return {
          group,
          students: list.length,
          enrollments: records.length,
          avgGrade: avg(records.map((e) => e.grade).filter(Number.isFinite)),
        };
      }).toSorted((a, b) => a.group.localeCompare(b.group, "uk"));
    },
  },
  // Варіант 3: динаміка записів на курси за днями
  daily: {
    title: "Динаміка записів на курси за днями",
    columns: ["date", "weekday", "enrollments", "cumulative", "courses", "graded"],
    build({ enrollments }) {
      const byDay = Map.groupBy(enrollments, (e) => e.enrolledAt);
      const days = [...byDay.keys()].toSorted();
      const weekday = new Intl.DateTimeFormat("uk", { weekday: "short", timeZone: "UTC" });
      let cumulative = 0;
      return days.map((date) => {
        const records = byDay.get(date);
        cumulative += records.length;
        return {
          date,
          weekday: weekday.format(new Date(`${date}T00:00:00Z`)),
          enrollments: records.length, // записів за день
          cumulative, // наростаючий підсумок
          courses: new Set(records.map((e) => e.courseId)).size, // різних курсів
          graded: records.filter((e) => Number.isFinite(e.grade)).length, // уже оцінено
        };
      });
    },
  },
};
// #endregion

// #region render
export function render(report, rows, format) {
  const { title, columns } = report;
  switch (format) {
    case "json":
      return `${JSON.stringify({ title, generatedAt: new Date().toISOString(), rows }, null, 2)}\n`;
    case "csv":
      return [columns, ...rows.map((r) => columns.map((c) => r[c]))]
        .map((cells) => cells.map((c) => escapeCell(c)).join(","))
        .join("\r\n").concat("\r\n");
    case "md": {
      const cell = (v) => (v === null || v === undefined ? "–" : String(v).replaceAll("|", "\\|"));
      return [
        `# ${title}`,
        "",
        `| ${columns.join(" | ")} |`,
        `|${columns.map(() => "---").join("|")}|`,
        ...rows.map((r) => `| ${columns.map((c) => cell(r[c])).join(" | ")} |`),
        "",
        `Рядків: ${rows.length}`,
        "",
      ].join("\n");
    }
    default:
      throw new UsageError(`Невідомий формат звіту "${format}": md, csv, json`);
  }
}
// #endregion

// Формує один звіт і записує файл reports/<name>.<format>
export async function buildReport(name, { format = "md", data, signal, outDir } = {}) {
  const report = REPORTS[name];
  if (!report) throw new UsageError(`Невідомий звіт "${name}". Доступні: ${Object.keys(REPORTS).join(", ")}, all`);
  const snapshot = data ?? (await service.snapshot());
  signal?.throwIfAborted();
  await yieldToLoop(); // даємо циклу подій обробити інші задачі
  const rows = report.build(snapshot);
  signal?.throwIfAborted();
  const dir = outDir ?? config.reportsDir;
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${name}.${format}`);
  await writeFile(file, render(report, rows, format), { encoding: "utf8", signal });
  return { name, file, rows: rows.length, data: rows };
}

// #region run-all
// Завдання 10: помилка одного звіту не перериває інші (Promise.allSettled),
// тривалість кожного обмежена AbortSignal.timeout()
export async function buildReports(names, {
  format = "md", concurrency = REPORT_CONCURRENCY, timeoutMs = 5000, outDir,
} = {}) {
  const data = await service.snapshot(); // одне читання даних для всіх звітів
  const limit = createLimit(concurrency);
  const tasks = names.map((name) => limit(async () => {
    const started = performance.now();
    try {
      const signal = AbortSignal.timeout(timeoutMs);
      const result = await buildReport(name, { format, data, signal, outDir });
      return { ...result, durationMs: Math.round(performance.now() - started) };
    } catch (err) {
      err.durationMs = Math.round(performance.now() - started);
      throw err;
    }
  }));
  const settled = await Promise.allSettled(tasks);
  return settled.map((s, i) => (s.status === "fulfilled"
    ? { name: names[i], status: "ok", durationMs: s.value.durationMs, file: s.value.file, rows: s.value.rows }
    : {
      name: names[i],
      status: "error",
      durationMs: s.reason.durationMs ?? null,
      reason: ["TimeoutError", "AbortError"].includes(s.reason.name)
        ? `перевищено тайм-аут ${timeoutMs} мс`
        : s.reason.message,
    }));
}
// #endregion
