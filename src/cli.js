#!/usr/bin/env node
// Точка входу консольної утиліти «Платформа обліку навчальних курсів»
import { parseArgs } from "node:util";
import { commands as crud } from "./commands/index.js";
import { ioCommands } from "./commands/io.js";
import { flushAudit } from "./events/auditLog.js"; // підписка журналу аудиту на події
import { AppError, UsageError } from "./utils/errors.js";
import { logger } from "./utils/logger.js";
import { closeDb } from "./db/knex.js";

const commands = { ...crud, ...ioCommands };

const HELP = `Платформа обліку навчальних курсів – консольна утиліта (варіант 3)

Використання: node src/cli.js <команда> [сутність] [id] [опції]

Команди:
  list <entity>                    список записів
  get <entity> <id>                один запис
  add <entity> --set поле=значення створити запис
  update <entity> <id> --set ...   змінити поля запису
  remove <entity> <id> [--yes]     видалити запис (--cascade – разом із записами на курси)
  stats                            статистика
  export <entity> [--out f.csv]    експорт у CSV (--delimiter, --bom)
  import <entity> --file f.tsv     потоковий імпорт CSV/TSV (--dry-run, --delimiter)
  import-all --dir каталог         імпорт teachers -> courses -> students -> enrollments
  report <courses|groups|daily|all> звіти (--format md|csv|json, --timeout мс)
  help                             ця довідка

Сутності: teachers, courses, students, enrollments

Опції:
  --where умова          фільтр, можна повторювати (логічне «і»):
                         поле=значення, поле!=значення, поле>=N, поле<=N, поле>N, поле<N,
                         поле~=текст (входження без урахування регістру), поле=null
  --teacher ПІБ          курси викладача за частиною ПІБ (лише list courses)
  --sort поля [--desc]   сортування: --sort semester,-credits (мінус – спадання)
  --page N --limit N     пагінація
  --fields a,b,c         лише вказані колонки
  --json                 результат у форматі JSON
  -y, --yes              видалення без підтвердження
  --cascade              каскадне видалення пов'язаних enrollments
  --delimiter d          роздільник CSV: tab | comma | semicolon | pipe | символ
  -v, --verbose          докладний журнал (рівень debug)

Коди виходу: 0 успіх, 1 помилка, 2 аргументи, 3 валідація,
             4 не знайдено, 5 конфлікт, 130 скасовано (Ctrl+C)`;

export const options = {
  where: { type: "string", multiple: true },
  set: { type: "string", multiple: true },
  sort: { type: "string" },
  desc: { type: "boolean" },
  page: { type: "string" },
  limit: { type: "string" },
  fields: { type: "string" },
  teacher: { type: "string" },
  json: { type: "boolean" },
  yes: { type: "boolean", short: "y" },
  cascade: { type: "boolean" },
  verbose: { type: "boolean", short: "v" },
  out: { type: "string" },
  file: { type: "string" },
  dir: { type: "string" },
  delimiter: { type: "string" },
  bom: { type: "boolean" },
  "dry-run": { type: "boolean" },
  format: { type: "string" },
  timeout: { type: "string" },
  only: { type: "string" },
  help: { type: "boolean", short: "h" },
};

function parseId(raw) {
  if (raw === undefined) return undefined;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) {
    throw new UsageError(`id має бути додатним цілим числом, отримано "${raw}"`);
  }
  return id;
}

// Перетворює будь-яку помилку на повідомлення в stderr і код виходу
export function handleError(err) {
  if (err instanceof AppError) {
    console.error(`Помилка: ${err.message}`);
    for (const detail of err.details) console.error(`  • ${detail}`);
    return err.exitCode;
  }
  if (err.name === "AbortError") {
    console.error("Операцію скасовано");
    return 130;
  }
  if (err.code?.startsWith("ERR_PARSE_ARGS")) {
    console.error(`Помилка аргументів: ${err.message}`);
    return 2;
  }
  logger.error("Неочікувана помилка", { name: err.name, message: err.message });
  console.error(err.stack);
  return 1;
}

// #region main
export async function main(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    options,
    allowPositionals: true,
  });
  if (values.verbose) logger.setLevel("debug");
  const [command = "help", entity, rawId] = positionals;
  if (values.help || command === "help") {
    console.log(HELP);
    return;
  }
  if (!Object.hasOwn(commands, command)) {
    throw new UsageError(`Невідома команда "${command}". Довідка: команда help`);
  }
  await commands[command]({ entity, id: parseId(rawId), values, positionals });
}

try {
  await main(process.argv.slice(2));
} catch (err) {
  process.exitCode = handleError(err);
}
await Promise.all([logger.flush(), flushAudit(), closeDb()]);
// #endregion
