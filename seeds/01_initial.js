// Початкове наповнення: в одній транзакції переносить дані з JSON-файлів ЛР1–ЛР3
// і створює три навчальні облікові записи. Пароль – зі змінної SEED_PASSWORD
import { readFile } from "node:fs/promises";
import path from "node:path";
import { config } from "../src/config.js";
import { hashPassword, checkPasswordPolicy } from "../src/auth/passwords.js";

const ENTITIES = ["teachers", "courses", "students", "enrollments"];

async function load(entity) {
  const text = await readFile(path.join(config.dataDir, `${entity}.json`), "utf8");
  return JSON.parse(text.replace(/^﻿/, ""));
}

export async function seed(knex) {
  const password = config.seedPassword;
  const problems = checkPasswordPolicy(password);
  if (problems.length > 0) {
    throw new Error(`SEED_PASSWORD у файлі .env не відповідає вимогам: ${problems.join("; ")}`);
  }
  const data = Object.fromEntries(await Promise.all(ENTITIES.map(async (e) => [e, await load(e)])));
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  await knex.transaction(async (trx) => {
    for (const table of ["refresh_tokens", "users", ...ENTITIES.toReversed()]) await trx(table).del();
    await trx("sqlite_sequence").del().catch(() => {}); // id знову з 1
    for (const entity of ENTITIES) {
      // Пакетна вставка частинами: обмеження SQLite на кількість параметрів запиту
      for (let i = 0; i < data[entity].length; i += 100) {
        await trx(entity).insert(data[entity].slice(i, i + 100));
      }
    }
    await trx("users").insert([
      { email: "admin@univ.edu.ua", role: "admin" },
      { email: "o.kovalenko@univ.edu.ua", role: "teacher", teacherId: 1 },
      { email: "a.petrenko@stud.univ.ua", role: "student", studentId: 1 },
    ].map((u) => ({ teacherId: null, studentId: null, ...u, passwordHash, createdAt: now })));
  });
}
