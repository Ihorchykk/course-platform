// Обмеження кількості одночасно виконуваних асинхронних задач (аналог пакета p-limit)
export function createLimit(concurrency) {
  if (!Number.isInteger(concurrency) || concurrency < 1) {
    throw new RangeError("concurrency має бути цілим числом >= 1");
  }
  const queue = [];
  let active = 0;

  function next() {
    if (active >= concurrency || queue.length === 0) return;
    active += 1;
    const { task, resolve, reject } = queue.shift();
    Promise.resolve()
      .then(task)
      .then(resolve, reject)
      .finally(() => {
        active -= 1;
        next();
      });
  }
  // Повертає функцію-обгортку: limit(() => asyncTask()) -> Promise з результатом задачі
  const limit = (task) => new Promise((resolve, reject) => {
    queue.push({ task, resolve, reject });
    next();
  });
  Object.defineProperty(limit, "active", { get: () => active });
  Object.defineProperty(limit, "pending", { get: () => queue.length });
  return limit;
}
