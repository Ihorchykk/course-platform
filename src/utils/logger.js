// Журнал із рівнями. Повідомлення йдуть у stderr, щоб не змішуватися
// з результатом команди у stdout (важливо для --json і перенаправлення виводу)
import { config } from "../config.js";

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const threshold = LEVELS[config.logLevel] ?? LEVELS.warn;

function write(level, message, extra) {
  if (LEVELS[level] < threshold) return;
  const time = new Date().toISOString();
  const suffix = extra === undefined ? "" : ` ${JSON.stringify(extra)}`;
  process.stderr.write(`${time} [${level.toUpperCase()}] ${message}${suffix}\n`);
}

export const logger = {
  debug: (message, extra) => write("debug", message, extra),
  info: (message, extra) => write("info", message, extra),
  warn: (message, extra) => write("warn", message, extra),
  error: (message, extra) => write("error", message, extra),
};
