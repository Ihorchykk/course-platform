// Потоковий імпорт CSV (ЛР2, завдання 5, 6, 8).
// Конвеєр: файл -> лічильник байтів -> розбір CSV -> валідація -> збирання -> createMany
import { createReadStream } from "node:fs";
import { access, stat, readdir, writeFile, mkdir } from "node:fs/promises";
import { Transform, Writable, Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { csvParse } from "../csv/parse.js";
import { csvStringify } from "../csv/stringify.js";
import { coerce, validate } from "../models/schemas.js";
import { createMany, assertEntity } from "../services/entityService.js";
import { bus, EVENTS } from "../events/bus.js";
import { UsageError, AppError } from "../utils/errors.js";
import { config } from "../config.js";

// Порожня клітинка CSV означає «значення відсутнє»: для nullable-полів – null
function cleanRecord(record) {
  return Object.fromEntries(Object.entries(record).map(([k, v]) => [k.trim(), v]));
}

export async function importCsv(entity, file, options = {}) {
  const {
    delimiter = ",", dryRun = false, signal, progressEvery = 1000, source,
  } = options;
  assertEntity(entity);
  let size = 0;
  if (!source) {
    await access(file).catch(() => {
      throw new UsageError(`Файл не знайдено: ${file}`);
    });
    size = (await stat(file)).size;
  }
  const started = performance.now();
  const accepted = [];
  const rejected = [];
  let processed = 0;
  let bytes = 0;

  // Лічильник прочитаних байтів для індикатора прогресу у відсотках (завдання 8)
  const countBytes = new Transform({
    transform(chunk, _encoding, callback) {
      bytes += chunk.length;
      callback(null, chunk);
    },
  });

  const validateRows = new Transform({
    objectMode: true,
    transform({ line, record, columnsMismatch }, _encoding, callback) {
      processed += 1;
      if (processed % progressEvery === 0) {
        const pct = size > 0 ? Math.min(100, Math.round((bytes / size) * 100)) : null;
        bus.emit(EVENTS.IMPORT_PROGRESS, { entity, processed, pct });
      }
      const { id: _id, ...data } = coerce(entity, cleanRecord(record)); // id призначає сервіс
      const errors = columnsMismatch
        ? ["кількість значень не збігається із заголовком"]
        : validate(entity, data);
      if (errors.length > 0) {
        rejected.push({ line, errors });
        callback();
      } else {
        callback(null, { line, data });
      }
    },
  });

  const collect = new Writable({
    objectMode: true,
    write(row, _encoding, callback) {
      accepted.push(row);
      callback();
    },
  });

  // pipeline з'єднує етапи, передає помилки і сигнал скасування всім потокам
  await pipeline(source ?? createReadStream(file), countBytes, csvParse({ delimiter }),
    validateRows, collect, { signal });
  // Перевірка після завершення читання: Ctrl+C під час розбору не дає часткового запису
  signal?.throwIfAborted();

  const result = await createMany(entity, accepted, { dryRun });
  for (const r of result.rejected) rejected.push(r); // без spread: масив може бути дуже великим
  rejected.sort((a, b) => a.line - b.line);
  const reportFile = rejected.length > 0
    ? await writeRejections(entity, rejected)
    : null;
  bus.emit(EVENTS.IMPORT_DONE, {
    entity, file, created: result.created, dryRun, rejected: rejected.length,
  });

  return {
    entity,
    file,
    dryRun,
    processed,
    created: result.created,
    rejected: rejected.length,
    rejections: rejected.slice(0, 100),
    reportFile,
    durationMs: Math.round(performance.now() - started),
  };
}

// Звіт про відхилені рядки: reports/import-<entity>-<час>.csv
async function writeRejections(entity, rejected) {
  await mkdir(config.reportsDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const file = path.join(config.reportsDir, `import-${entity}-${stamp}.csv`);
  const rows = rejected.map(({ line, errors }) => ({ line, errors: errors.join("; ") }));
  const chunks = [];
  await pipeline(Readable.from(rows), csvStringify({ columns: ["line", "errors"], bom: true }),
    new Writable({
      write(chunk, _e, cb) { chunks.push(chunk); cb(); },
    }));
  await writeFile(file, Buffer.concat(chunks.map((c) => Buffer.from(c))));
  return file;
}

// #region import-all
// Імпорт усіх файлів каталогу в порядку, що зберігає цілісність зовнішніх ключів
// (завдання 6). Файли: <entity>.csv або <entity>.tsv. Критична помилка (пошкоджений
// файл, некоректні лапки) зупиняє імпорт наступних файлів
export const IMPORT_ORDER = ["teachers", "courses", "students", "enrollments"];

export async function importAll(dir, options = {}) {
  const names = await readdir(dir).catch(() => {
    throw new UsageError(`Каталог не знайдено: ${dir}`);
  });
  const results = [];
  for (const entity of IMPORT_ORDER) {
    const name = names.find((n) => n === `${entity}.csv` || n === `${entity}.tsv`);
    if (!name) continue;
    const delimiter = name.endsWith(".tsv") ? "\t" : options.delimiter;
    try {
      results.push(await importCsv(entity, path.join(dir, name), { ...options, delimiter }));
    } catch (err) {
      if (err.name === "AbortError") throw err;
      results.push({ entity, file: name, failed: true, error: err.message });
      // Критична помилка: наступні сутності можуть посилатися на неімпортовані записи
      throw Object.assign(new AppError(`Імпорт зупинено на ${name}: ${err.message}`,
        { exitCode: 3, code: "VALIDATION" }), { results });
    }
  }
  if (results.length === 0) {
    throw new UsageError(`У каталозі ${dir} немає файлів ${IMPORT_ORDER.map((e) => `${e}.csv`).join(", ")}`);
  }
  return results;
}
// #endregion
