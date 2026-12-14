// ЛР2, завдання 7: порівняння потокового імпорту і варіанта readFile + split("\n").
//   node scripts/bench-import.js --file samples/big-enrollments.tsv [--runs 3]
// Кожне вимірювання виконується в окремому процесі, щоб пам'ять не накопичувалася.
// Режими: stream / readFile – розбір і валідація всіх рядків (без збереження в пам'яті);
// stream-full – повний імпорт importCsv --dry-run (з createMany і звітом про відхилення)
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    file: { type: "string", default: "samples/big-enrollments.tsv" },
    runs: { type: "string", default: "3" },
    mode: { type: "string" }, // внутрішній параметр дочірнього процесу
    entity: { type: "string", default: "enrollments" },
  },
});

// Пікова пам'ять: опитування process.memoryUsage() кожні 20 мс
function trackMemory() {
  let rss = 0;
  let heap = 0;
  const sample = () => {
    const m = process.memoryUsage();
    rss = Math.max(rss, m.rss);
    heap = Math.max(heap, m.heapUsed);
  };
  const timer = setInterval(sample, 20);
  return () => {
    clearInterval(timer);
    sample();
    return { rssMb: +(rss / 1048576).toFixed(1), heapMb: +(heap / 1048576).toFixed(1) };
  };
}

if (values.mode) {
  const { coerce, validate } = await import("../src/models/schemas.js");
  const { importCsv } = await import("../src/importers/importService.js");
  const { csvParse } = await import("../src/csv/parse.js");
  const { createReadStream } = await import("node:fs");
  const { Writable } = await import("node:stream");
  const { pipeline } = await import("node:stream/promises");
  const stop = trackMemory();
  const t0 = performance.now();
  let processed = 0;
  let valid = 0;
  if (values.mode === "stream-full") {
    const r = await importCsv(values.entity, values.file, { delimiter: "\t", dryRun: true });
    processed = r.processed;
    valid = r.processed - r.rejected;
  } else if (values.mode === "stream") {
    await pipeline(createReadStream(values.file), csvParse({ delimiter: "\t" }), new Writable({
      objectMode: true,
      write({ record }, _e, cb) {
        processed += 1;
        if (validate(values.entity, coerce(values.entity, record)).length === 0) valid += 1;
        cb();
      },
    }));
  } else {
    // Наївний варіант: увесь файл у пам'яті, поділ за переведенням рядка
    const text = await readFile(values.file, "utf8");
    const lines = text.split("\n").map((l) => l.replace(/\r$/, "")).filter(Boolean);
    const header = lines[0].split("\t");
    for (let i = 1; i < lines.length; i += 1) {
      const cells = lines[i].split("\t");
      const record = Object.fromEntries(header.map((h, j) => [h, cells[j] ?? ""]));
      if (validate(values.entity, coerce(values.entity, record)).length === 0) valid += 1;
    }
    processed = lines.length - 1;
  }
  const memory = stop();
  console.log(JSON.stringify({ processed, valid, ms: Math.round(performance.now() - t0), ...memory }));
} else {
  const runs = Number(values.runs);
  const table = [];
  for (const mode of ["stream", "readFile", "stream-full"]) {
    for (let run = 1; run <= runs; run += 1) {
      const child = spawnSync(process.execPath,
        [import.meta.filename, "--mode", mode, "--file", values.file],
        { encoding: "utf8", env: { ...process.env, LOG_LEVEL: "silent", LOG_TO_FILE: "false" } });
      if (child.status !== 0) {
        console.error(child.stderr);
        process.exit(1);
      }
      table.push({ mode, run, ...JSON.parse(child.stdout.trim().split("\n").at(-1)) });
    }
  }
  console.table(table);
}
