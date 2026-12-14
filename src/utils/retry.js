// Повторні спроби асинхронної операції з експоненційною затримкою (ЛР2, завдання 1).
// Використовується для атомарного запису: у Windows rename() може тимчасово
// повертати EPERM/EBUSY, якщо файл відкрито антивірусом або індексатором
import { setTimeout as sleep } from "node:timers/promises";

const TRANSIENT = new Set(["EBUSY", "EPERM", "EACCES", "EAGAIN", "EMFILE"]);

export async function retry(operation, {
  retries = 3, delay = 50, factor = 2, shouldRetry = (err) => TRANSIENT.has(err?.code),
} = {}) {
  let attempt = 0;
  for (;;) {
    try {
      return await operation(attempt);
    } catch (err) {
      if (attempt >= retries || !shouldRetry(err)) throw err;
      await sleep(delay * factor ** attempt);
      attempt += 1;
    }
  }
}
