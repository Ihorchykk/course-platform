// Модульні тести обмеження паралельності, повторних спроб, паролів і звітів
import { describe, it, expect } from "vitest";
import { createLimit } from "../../src/utils/limit.js";
import { retry } from "../../src/utils/retry.js";
import { checkPasswordPolicy } from "../../src/auth/passwords.js";
import { REPORTS, render } from "../../src/reports/reportService.js";
import { gradeStats, computeStats } from "../../src/services/entityService.js";

describe("createLimit()", () => {
  it("виконує не більше заданої кількості задач одночасно", async () => {
    const limit = createLimit(2);
    let active = 0;
    let peak = 0;
    const task = () => limit(async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 5));
      active -= 1;
      return "ok";
    });
    const results = await Promise.all(Array.from({ length: 6 }, task));
    expect(peak).toBe(2);
    expect(results).toHaveLength(6);
  });

  it("відхилена задача не блокує чергу", async () => {
    const limit = createLimit(1);
    const failed = limit(() => Promise.reject(new Error("збій")));
    await expect(failed).rejects.toThrow("збій");
    await expect(limit(() => 42)).resolves.toBe(42);
  });

  it("перевіряє аргумент concurrency", () => {
    expect(() => createLimit(0)).toThrow(RangeError);
  });
});

describe("retry()", () => {
  it("повторює тимчасові помилки і повертає результат", async () => {
    let calls = 0;
    const result = await retry(async () => {
      calls += 1;
      if (calls < 3) throw Object.assign(new Error("busy"), { code: "EBUSY" });
      return "done";
    }, { delay: 1 });
    expect(result).toBe("done");
    expect(calls).toBe(3);
  });

  it("не повторює постійні помилки", async () => {
    let calls = 0;
    await expect(retry(async () => { calls += 1; throw Object.assign(new Error("no"), { code: "ENOENT" }); }))
      .rejects.toThrow("no");
    expect(calls).toBe(1);
  });
});

describe("checkPasswordPolicy() – варіант 3", () => {
  it("вимагає 12 символів, літеру і цифру", () => {
    expect(checkPasswordPolicy("Kursova-2026")).toEqual([]);
    expect(checkPasswordPolicy("short1")).toContain("password: щонайменше 12 символів");
    expect(checkPasswordPolicy("лише-літери-без-цифр")).toContain("password: має містити цифру");
    expect(checkPasswordPolicy("123456789012")).toContain("password: має містити літеру");
  });
});

describe("звіти і статистика", () => {
  const data = {
    teachers: [{ id: 1 }],
    courses: [{ id: 1, code: "DB-201", title: "Бази даних", credits: 5, maxStudents: 4 }],
    students: [{ id: 1, group: "КН-31" }, { id: 2, group: "КН-31" }],
    enrollments: [
      { id: 1, studentId: 1, courseId: 1, enrolledAt: "2026-09-01", grade: 90 },
      { id: 2, studentId: 2, courseId: 1, enrolledAt: "2026-09-01", grade: null },
      { id: 3, studentId: 1, courseId: 1, enrolledAt: "2026-09-03", grade: 61 },
    ],
  };

  it("звіт варіанта 3: динаміка записів за днями з наростаючим підсумком", () => {
    const rows = REPORTS.daily.build(data);
    expect(rows.map((r) => [r.date, r.enrollments, r.cumulative, r.graded]))
      .toEqual([["2026-09-01", 2, 2, 1], ["2026-09-03", 1, 3, 1]]);
    expect(render(REPORTS.daily, rows, "md")).toContain("| 2026-09-03 |");
  });

  it("частка записів без оцінки (статистика варіанта 3)", () => {
    expect(computeStats(data).ungradedShare).toEqual({ ungraded: 1, total: 3, pct: 33.3 });
  });

  it("статистика оцінок курсу за шкалою ECTS", () => {
    const s = gradeStats(data.courses[0], data.enrollments);
    expect(s).toMatchObject({ enrolled: 3, graded: 2, ungraded: 1, avg: 75.5, median: 75.5 });
    expect(s.ects).toMatchObject({ A: 1, E: 1 });
  });
});
