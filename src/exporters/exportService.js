// Експорт сутності у CSV (ЛР2, завдання 4): масив записів -> потік об'єктів -> CSV -> файл
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { csvStringify } from "../csv/stringify.js";
import { schemas } from "../models/schemas.js";
import * as service from "../services/entityService.js";

export const columnsOf = (entity) => ["id", ...Object.keys(schemas[entity])];

// destination – шлях до файлу або Writable (наприклад, HTTP-відповідь у ЛР3)
export async function exportCsv(entity, destination, {
  delimiter = ",", bom = false, items, signal,
} = {}) {
  const records = items ?? (await service.all(entity));
  let target = destination;
  if (typeof destination === "string") {
    await mkdir(path.dirname(path.resolve(destination)), { recursive: true });
    target = createWriteStream(destination);
  }
  await pipeline(
    Readable.from(records),
    csvStringify({ columns: columnsOf(entity), delimiter, bom }),
    target,
    { signal },
  );
  return { entity, count: records.length, file: typeof destination === "string" ? destination : null };
}
