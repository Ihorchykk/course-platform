// Журнал із рівнями (ЛР1, завдання 10).
// У консоль повідомлення йдуть у stderr, щоб не змішуватися з результатом команди
// у stdout (важливо для --json > out.json). Паралельно рядки дописуються у logs/app.log
import { appendFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { config } from "../config.js";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
let threshold = LEVELS[config.logLevel] ?? LEVELS.warn;
const logFile = path.join(config.logDir, "app.log");

// Записи у файл виконуються послідовно ланцюжком промісів – рядки не перемішуються
let queue = mkdir(config.logDir, { recursive: true }).catch(() => {});
function toFile(line) {
  if (!config.logToFile) return;
  queue = queue.then(() => appendFile(logFile, `${line}\n`, "utf8")).catch(() => {});
}

function write(level, message, extra, { force = false } = {}) {
  const time = new Date().toISOString();
  const suffix = extra === undefined ? "" : ` ${JSON.stringify(extra)}`;
  const line = config.logFormat === "json"
    ? JSON.stringify({ time, level, message, ...(extra ?? {}) })
    : `${time} [${level.toUpperCase()}] ${message}${suffix}`;
  if (LEVELS[level] >= threshold) process.stderr.write(`${line}\n`);
  if (force || LEVELS[level] >= threshold) toFile(line);
}

export const logger = {
  debug: (message, extra) => write("debug", message, extra),
  info: (message, extra) => write("info", message, extra),
  warn: (message, extra) => write("warn", message, extra),
  error: (message, extra) => write("error", message, extra),
  // Зміна даних: завжди окремий рядок у файлі журналу, незалежно від рівня
  change: (message, extra) => write("info", message, extra, { force: true }),
  setLevel(level) {
    if (Object.hasOwn(LEVELS, level)) threshold = LEVELS[level];
  },
  flush: () => queue,
};
