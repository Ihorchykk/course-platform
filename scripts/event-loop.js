// Демонстрація порядку виконання колбеків у циклі подій: node scripts/event-loop.js
// Планування виконується в колбеку введення-виведення, тому порядок детермінований
import { readFile } from "node:fs";

console.log("1. Синхронний код модуля");

readFile(import.meta.filename, () => {
  console.log("3. Колбек readFile (фаза poll)");
  setTimeout(() => console.log("7. setTimeout(0) (фаза timers наступної ітерації)"), 0);
  setImmediate(() => console.log("6. setImmediate (фаза check)"));
  Promise.resolve().then(() => console.log("5. Promise.then (черга мікрозадач)"));
  process.nextTick(() => console.log("4. process.nextTick (черга nextTick)"));
});

console.log("2. Синхронний код модуля завершено");
