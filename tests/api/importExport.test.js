// Інтеграційні тести імпорту, експорту і звітів над базою даних (ЛР2 + ЛР4)
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setupDb, db } from "../helpers.js";
import { importCsv, importAll } from "../../src/importers/importService.js";
import { exportCsv } from "../../src/exporters/exportService.js";
import { buildReports, buildReport } from "../../src/reports/reportService.js";
import { bus, EVENTS } from "../../src/events/bus.js";

let dir;
beforeAll(async () => {
  await setupDb();
  dir = await mkdtemp(path.join(tmpdir(), "cp-test-"));
  process.env.REPORTS_DIR = dir;
});
afterAll(async () => {
  await db.destroy();
  await rm(dir, { recursive: true, force: true });
});

describe("імпорт CSV/TSV", () => {
  it("dry-run: 3 рядки можна створити, 3 відхилено, база не змінюється", async () => {
    const before = await db("enrollments").count({ n: "*" });
    const result = await importCsv("enrollments", "samples/enrollments.tsv", { delimiter: "\t", dryRun: true });
    expect(result).toMatchObject({ processed: 6, created: 3, rejected: 3 });
    expect(result.rejections.map((r) => r.line)).toEqual([5, 6, 7]);
    expect(await db("enrollments").count({ n: "*" })).toEqual(before);
  });

  it("імпорт зберігає коректні рядки і генерує подію прогресу та завершення", async () => {
    const events = [];
    const onDone = (e) => events.push(e);
    bus.on(EVENTS.IMPORT_DONE, onDone);
    const result = await importCsv("enrollments", "samples/enrollments.tsv", { delimiter: "\t", progressEvery: 2 });
    bus.off(EVENTS.IMPORT_DONE, onDone);
    expect(result.created).toBe(3);
    expect(events).toHaveLength(1);
    expect(await db("enrollments").where({ studentId: 2, courseId: 2 }).first()).toBeDefined();
  });

  it("неіснуючий файл – помилка використання", async () => {
    await expect(importCsv("enrollments", "nope.tsv")).rejects.toThrow(/Файл не знайдено/);
  });

  it("import-all імпортує в порядку зовнішніх ключів і зупиняється на критичній помилці", async () => {
    const src = path.join(dir, "all");
    await (await import("node:fs/promises")).mkdir(src);
    await writeFile(path.join(src, "teachers.csv"),
      "fullName,email,department,position\nНовий Викладач,new.t@univ.edu.ua,Кафедра ПІ,доцент\n");
    await writeFile(path.join(src, "courses.csv"),
      "code,title,credits,semester,teacherId,maxStudents,hours\nNEW-101,Новий курс,3,1,6,30,90\nBAD-101,Курс,3,1,99,30,90\n");
    await writeFile(path.join(src, "students.csv"), 'fullName\n"broken\n');
    const err = await importAll(src).catch((e) => e);
    expect(err.message).toMatch(/Імпорт зупинено на students\.csv/);
    const [teachers, courses] = err.results;
    expect(teachers.created).toBe(1);
    expect(courses).toMatchObject({ created: 1, rejected: 1 });
    expect(courses.rejections[0]).toEqual({ line: 3, errors: ["teacherId: у teachers немає запису з id=99"] });
  });
});

describe("експорт і звіти", () => {
  it("експортує курси у CSV з BOM і крапкою з комою", async () => {
    const file = path.join(dir, "courses.csv");
    const result = await exportCsv("courses", file, { delimiter: ";", bom: true });
    const text = await readFile(file, "utf8");
    expect(result.count).toBeGreaterThan(0);
    expect(text.startsWith("﻿id;code;title;credits;semester;teacherId;maxStudents;hours\r\n")).toBe(true);
  });

  it("формує всі звіти з обмеженням паралельності у трьох форматах", async () => {
    for (const format of ["md", "csv", "json"]) {
      const summary = await buildReports(["courses", "groups", "daily"], { format, outDir: dir });
      expect(summary.every((s) => s.status === "ok")).toBe(true);
    }
    const daily = JSON.parse(await readFile(path.join(dir, "daily.json"), "utf8"));
    expect(daily.rows[0]).toMatchObject({ date: "2026-09-01", enrollments: 3, cumulative: 3 });
  });

  it("помилка одного звіту не перериває інші (allSettled)", async () => {
    const summary = await buildReports(["daily", "unknown"], { outDir: dir });
    expect(summary.map((s) => s.status)).toEqual(["ok", "error"]);
    expect(summary[1].reason).toMatch(/Невідомий звіт/);
    await expect(buildReport("daily", { format: "xml", outDir: dir })).rejects.toThrow(/Невідомий формат/);
  });
});
