// ЛР2, завдання 2: три власні сценарії порядку виконання колбеків.
//   node scripts/event-loop-scenarios.js [1|2|3]
// Кожен сценарій запускається з колбека введення-виведення (фаза poll),
// щоб порядок не залежав від часу запуску процесу
import { readFile } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";

const log = (text) => console.log(`  ${text}`);

// Сценарій 1. Вкладені process.nextTick і проміси.
// Черга nextTick спорожнюється повністю (разом із щойно доданими) до мікрозадач
function nestedTicks(done) {
  log("A. синхронний код");
  process.nextTick(() => {
    log("B. nextTick 1");
    process.nextTick(() => log("D. nextTick, вкладений у nextTick 1"));
    Promise.resolve().then(() => log("F. then, створений у nextTick 1"));
  });
  process.nextTick(() => log("C. nextTick 2"));
  Promise.resolve().then(() => {
    log("E. then 1");
    process.nextTick(() => log("G. nextTick, створений у then 1"));
  });
  setImmediate(() => { log("H. setImmediate"); done(); });
}

// Сценарій 2. setImmediate і setTimeout(0) у колбеку таймера.
// Після фази timers іде фаза check, тож setImmediate виконується раніше
// за таймер, запланований з колбека таймера (він потрапить у наступну ітерацію)
function immediateInTimer(done) {
  setTimeout(() => {
    log("A. колбек setTimeout (фаза timers)");
    setTimeout(() => { log("D. setTimeout(0) з таймера (наступна ітерація)"); done(); }, 0);
    setImmediate(() => log("C. setImmediate з таймера (фаза check цієї ітерації)"));
    process.nextTick(() => log("B. nextTick з таймера (одразу після колбека)"));
  }, 0);
}

// Сценарій 3. await у циклі: послідовне і паралельне очікування.
// Кожен await віддає керування; синхронний код після виклику async-функції
// виконується раніше за продовження після першого await
async function awaitInLoop(done) {
  const work = async (label, ms) => { await sleep(ms); return label; };
  const t0 = performance.now();
  const run = (async () => {
    for (const ms of [30, 20, 10]) {
      log(`послідовно: ${await work(`${ms} мс`, ms)} (минуло ${Math.round(performance.now() - t0)} мс)`);
    }
    const t1 = performance.now();
    const all = await Promise.all([30, 20, 10].map((ms) => work(`${ms} мс`, ms)));
    log(`паралельно Promise.all: [${all.join(", ")}] за ${Math.round(performance.now() - t1)} мс`);
  })();
  log("синхронний код після виклику async-функції виконується першим");
  await run;
  done();
}

const scenarios = [
  ["Вкладені nextTick і проміси", nestedTicks],
  ["setImmediate у колбеку таймера", immediateInTimer],
  ["await у циклі", awaitInLoop],
];
const only = Number(process.argv[2]);

for (const [i, [title, fn]] of scenarios.entries()) {
  if (only && only !== i + 1) continue;
  console.log(`\nСценарій ${i + 1}. ${title}`);
  await new Promise((resolve) => readFile(import.meta.filename, () => fn(resolve)));
}
