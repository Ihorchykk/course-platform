// Сховище у JSON-файлах: одна сутність – один файл data/<entity>.json
import { readFile, writeFile, rename, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";
import { AppError } from "../utils/errors.js";
import { logger } from "../utils/logger.js";
import { retry } from "../utils/retry.js";

const fileOf = (entity) => path.join(config.dataDir, `${entity}.json`);

export async function readAll(entity) {
  const file = fileOf(entity);
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      logger.debug(`${file} не існує – повертаємо порожню колекцію`);
      return [];
    }
    throw err;
  }
  let data;
  try {
    // BOM додає Блокнот Windows; JSON.parse його не приймає
    data = JSON.parse(text.replace(/^﻿/, ""));
  } catch (err) {
    throw new AppError(`${path.basename(file)}: некоректний JSON (${err.message})`);
  }
  if (!Array.isArray(data)) {
    throw new AppError(`${path.basename(file)}: очікується масив записів`);
  }
  return data;
}

// #region write
let counter = 0;
export async function writeAll(entity, items) {
  const file = fileOf(entity);
  // унікальне ім'я тимчасового файлу: pid + лічильник (паралельні записи в одному процесі)
  const tmp = `${file}.${process.pid}.${(counter += 1)}.tmp`;
  await mkdir(path.dirname(file), { recursive: true });
  // Спочатку повністю записуємо тимчасовий файл, потім атомарно замінюємо основний:
  // збій під час запису не пошкодить наявні дані
  try {
    await writeFile(tmp, `${JSON.stringify(items, null, 2)}\n`, "utf8");
    await retry(() => rename(tmp, file)); // повторні спроби для EPERM/EBUSY у Windows
  } catch (err) {
    await rm(tmp, { force: true });
    throw err;
  }
  logger.debug(`${path.basename(file)}: збережено записів – ${items.length}`);
}
// #endregion
