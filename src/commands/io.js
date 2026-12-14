// Команди ЛР2: export, import, import-all, report
import path from "node:path";
import { exportCsv } from "../exporters/exportService.js";
import { importCsv, importAll } from "../importers/importService.js";
import { buildReport, buildReports, REPORTS } from "../reports/reportService.js";
import { resolveDelimiter } from "../csv/parse.js";
import { bus, EVENTS } from "../events/bus.js";
import { formatTable } from "../utils/format.js";
import { UsageError } from "../utils/errors.js";
import { need, output, positiveInt } from "./index.js";

// Роздільник: явний --delimiter, інакше за розширенням (.tsv – табуляція), інакше кома
function delimiterFor(file, values) {
  if (values.delimiter !== undefined) return resolveDelimiter(values.delimiter);
  return file && file.toLowerCase().endsWith(".tsv") ? "\t" : ",";
}

// Скасування за Ctrl+C (SIGINT): pipeline отримує AbortSignal, файли даних не змінюються
function abortOnSigint() {
  const controller = new AbortController();
  const onSigint = () => {
    process.stderr.write("\nСкасування імпорту...\n");
    controller.abort();
  };
  process.once("SIGINT", onSigint);
  return { signal: controller.signal, dispose: () => process.off("SIGINT", onSigint) };
}

// Індикатор прогресу у stderr (stdout лишається для результату)
function showProgress() {
  const onProgress = ({ entity, processed, pct }) => {
    const percent = pct === null ? "" : ` (${pct} %)`;
    process.stderr.write(`\r  ${entity}: оброблено ${processed.toLocaleString("uk")}${percent}   `);
  };
  bus.on(EVENTS.IMPORT_PROGRESS, onProgress);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    bus.off(EVENTS.IMPORT_PROGRESS, onProgress);
    if (process.stderr.isTTY) process.stderr.write("\r\x1b[K");
  };
}

function renderImport(r) {
  return [
    `${r.dryRun ? "Перевірка (dry-run)" : "Імпорт"} ${r.entity} з ${r.file}`,
    `  оброблено рядків: ${r.processed}`,
    `  ${r.dryRun ? "можна створити" : "створено"}: ${r.created}`,
    `  відхилено: ${r.rejected}`,
    `  тривалість: ${r.durationMs} мс`,
    ...(r.reportFile ? [`  звіт про відхилення: ${r.reportFile}`] : []),
    ...r.rejections.slice(0, 20).map((x) => `  рядок ${x.line}: ${x.errors.join("; ")}`),
    ...(r.rejected > 20 ? [`  ... ще ${r.rejected - 20} (див. звіт)`] : []),
  ].join("\n");
}

export const ioCommands = {
  async export({ entity, values }) {
    need(entity);
    const file = values.out ?? path.join("exports", `${entity}.csv`);
    const result = await exportCsv(entity, file, {
      delimiter: delimiterFor(file, values), bom: values.bom,
    });
    output(result, values.json, (r) => `Експортовано ${r.count} записів ${r.entity} у ${r.file}`);
  },

  async import({ entity, values }) {
    need(entity);
    if (!values.file) throw new UsageError("Вкажіть файл: --file шлях.csv");
    const { signal, dispose } = abortOnSigint();
    const stop = showProgress();
    try {
      const result = await importCsv(entity, values.file, {
        delimiter: delimiterFor(values.file, values), dryRun: values["dry-run"], signal,
      });
      stop();
      output(result, values.json, renderImport);
    } finally {
      stop();
      dispose();
    }
  },

  async "import-all"({ values }) {
    if (!values.dir) throw new UsageError("Вкажіть каталог: --dir шлях");
    const { signal, dispose } = abortOnSigint();
    try {
      const results = await importAll(values.dir, {
        delimiter: values.delimiter ? resolveDelimiter(values.delimiter) : ",",
        dryRun: values["dry-run"],
        signal,
      });
      output(results, values.json, (list) => list.map(renderImport).join("\n\n"));
    } catch (err) {
      for (const r of err.results ?? []) {
        if (!r.failed) console.log(`${renderImport(r)}\n`);
      }
      throw err;
    } finally {
      dispose();
    }
  },

  // report <courses|groups|daily|all> [--format md|csv|json] [--timeout мс]
  async report({ entity: name = "all", values }) {
    const format = values.format ?? "md";
    if (name !== "all") {
      const r = await buildReport(name, { format });
      output({ name: r.name, file: r.file, rows: r.data }, values.json, () =>
        `${formatTable(r.data)}\n\nЗвіт збережено: ${r.file}`);
      return;
    }
    const names = values.only ? values.only.split(",") : Object.keys(REPORTS);
    const summary = await buildReports(names, {
      format, timeoutMs: positiveInt(values.timeout, 5000, "timeout"),
    });
    output(summary, values.json, (rows) => formatTable(rows,
      ["name", "status", "durationMs", "rows", "file", "reason"]));
    if (summary.some((s) => s.status === "error")) process.exitCode = 1;
  },
};
