// Генератор великого TSV-файлу записів на курси з урахуванням зворотного тиску
// (ЛР2, п. 3.7; варіант 3 – enrollments, табуляція, 200 тис. рядків):
//   node scripts/gen-enrollments-csv.js --count 200000 --out samples/big-enrollments.tsv
//   [--invalid 5] [--hwm 16384] [--ignore-backpressure]
import { createWriteStream } from "node:fs";
import { mkdir } from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    count: { type: "string", default: "200000" },
    out: { type: "string", default: "samples/big-enrollments.tsv" },
    invalid: { type: "string", default: "5" }, // відсоток некоректних рядків
    delimiter: { type: "string", default: "\t" },
    hwm: { type: "string" }, // highWaterMark потоку запису, байт
    "ignore-backpressure": { type: "boolean" },
    students: { type: "string", default: "12" },
    courses: { type: "string", default: "8" },
  },
});
const count = Number(values.count);
const invalidPct = Number(values.invalid);
const d = values.delimiter === "tab" ? "\t" : values.delimiter;
const students = Number(values.students);
const courses = Number(values.courses);

await mkdir(path.dirname(path.resolve(values.out)), { recursive: true });
const stream = createWriteStream(values.out, values.hwm
  ? { highWaterMark: Number(values.hwm) } : undefined);

let drainWaits = 0;
let peakRss = 0;
const started = performance.now();
async function write(text) {
  // write() повертає false, коли внутрішній буфер перевищив highWaterMark:
  // генерацію слід призупинити до події 'drain' (зворотний тиск)
  if (!stream.write(text) && !values["ignore-backpressure"]) {
    drainWaits += 1;
    await once(stream, "drain");
  }
}

await write(`studentId${d}courseId${d}enrolledAt${d}grade\r\n`);
for (let i = 1; i <= count; i += 1) {
  const invalid = (i * 7919) % 100 < invalidPct; // детермінований вибір
  const studentId = (i % students) + 1;
  const courseId = ((i * 31) % courses) + 1;
  const day = String((i % 28) + 1).padStart(2, "0");
  const date = invalid ? `2026-09-${day}x` : `2026-09-${day}`;
  const grade = i % 3 === 0 ? "" : String(55 + (i % 46));
  await write(`${studentId}${d}${courseId}${d}${date}${d}${grade}\r\n`);
  if (i % 10000 === 0) peakRss = Math.max(peakRss, process.memoryUsage().rss);
}
stream.end();
await once(stream, "finish");
peakRss = Math.max(peakRss, process.memoryUsage().rss);

const result = {
  file: values.out,
  rows: count,
  drainWaits,
  durationMs: Math.round(performance.now() - started),
  peakRssMb: Number((peakRss / 1024 / 1024).toFixed(1)),
};
console.log(JSON.stringify(result));
