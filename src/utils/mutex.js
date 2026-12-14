// Асинхронне взаємне виключення за ключем (ЛР3, п. 3.6).
// Кожна нова операція додається в кінець ланцюжка промісів попередніх операцій
// з тим самим ключем, тому цикли «прочитати – змінити – записати» не перекриваються
const tails = new Map();

// Вимкнення блокування для експерименту з втраченим оновленням (ЛР3, завдання 11)
const disabled = process.env.DISABLE_LOCK === "true";

export function withLock(key, operation) {
  if (disabled) return Promise.resolve().then(operation);
  const previous = tails.get(key) ?? Promise.resolve();
  const run = previous.then(() => operation());
  const tail = run.catch(() => {}); // помилка операції не блокує наступні
  tails.set(key, tail);
  tail.then(() => {
    if (tails.get(key) === tail) tails.delete(key);
  });
  return run;
}
