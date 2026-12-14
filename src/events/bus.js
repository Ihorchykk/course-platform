// Шина доменних подій застосунку (шаблон «спостерігач» на основі EventEmitter)
import { EventEmitter } from "node:events";

export const EVENTS = Object.freeze({
  CREATED: "entity:created",
  UPDATED: "entity:updated",
  REMOVED: "entity:removed",
  IMPORT_PROGRESS: "import:progress",
  IMPORT_DONE: "import:done",
});

// captureRejections: відхилений проміс async-обробника стає подією 'error'
export const bus = new EventEmitter({ captureRejections: true });
bus.setMaxListeners(20);

// Без обробника подія 'error' завершила б процес неперехопленим винятком
bus.on("error", (err) => {
  process.stderr.write(`[events] помилка обробника: ${err.message}\n`);
});
