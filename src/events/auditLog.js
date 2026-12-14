// Журнал аудиту (ЛР2, завдання 3): кожна зміна даних – окремий рядок JSON Lines
// у файлі logs/audit.log. Модуль підписується на події шини при імпорті
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { bus, EVENTS } from "./bus.js";
import { config } from "../config.js";

const file = path.join(config.logDir, "audit.log");
let queue = Promise.resolve();
let started = false;

function append(entry) {
  if (!config.logToFile) return;
  const line = `${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`;
  // Послідовний запис: рядки не перемішуються навіть за кількох подій поспіль
  queue = queue
    .then(async () => {
      if (!started) {
        await mkdir(config.logDir, { recursive: true });
        started = true;
      }
      await appendFile(file, line, "utf8");
    })
    .catch((err) => bus.emit("error", err));
}

bus.on(EVENTS.CREATED, ({ entity, record }) =>
  append({ event: EVENTS.CREATED, entity, id: record.id, after: record }));
bus.on(EVENTS.UPDATED, ({ entity, before, record }) =>
  append({ event: EVENTS.UPDATED, entity, id: record.id, before, after: record }));
bus.on(EVENTS.REMOVED, ({ entity, record, cascade }) =>
  append({ event: EVENTS.REMOVED, entity, id: record.id, before: record, cascade }));
bus.on(EVENTS.IMPORT_DONE, ({ entity, created, rejected, dryRun, file: source }) => {
  if (!dryRun) append({ event: EVENTS.IMPORT_DONE, entity, created, rejected, file: source });
});

// Очікування завершення записів перед виходом з процесу
export const flushAudit = () => queue;
