// ЛР3, завдання 11: експеримент із втраченим оновленням.
//   node scripts/lost-update.js            – з блокуванням withLock
//   DISABLE_LOCK=true node scripts/lost-update.js – без блокування
// 200 одночасних POST /api/students до застосунку на копії даних; рахуємо, скільки
// записів реально збереглося у файлі
import { mkdtemp, cp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const dir = await mkdtemp(path.join(tmpdir(), "lost-update-"));
await cp(path.resolve(import.meta.dirname, "../data"), dir, { recursive: true });
process.env.DATA_DIR = dir;
process.env.LOG_LEVEL = "silent";
process.env.LOG_TO_FILE = "false";
process.env.RATE_LIMIT = "100000";

const { createApp } = await import("../src/http/app.js");
const server = createApp().listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}/api`;

const N = Number(process.argv[2] ?? 200);
const before = JSON.parse(await readFile(path.join(dir, "students.json"), "utf8")).length;
const responses = await Promise.all(Array.from({ length: N }, (_, i) =>
  fetch(`${base}/students`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      fullName: `Студент ${i}`, email: `lost${i}@stud.univ.ua`, group: "КН-31", year: 3, scholarship: false,
    }),
  }).then((r) => r.status)));
const after = JSON.parse(await readFile(path.join(dir, "students.json"), "utf8")).length;
server.close();
await rm(dir, { recursive: true, force: true });

const ok = responses.filter((s) => s === 201).length;
console.log(JSON.stringify({
  lock: process.env.DISABLE_LOCK !== "true",
  requests: N,
  status201: ok,
  saved: after - before,
  lost: ok - (after - before),
}));
