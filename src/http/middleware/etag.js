// ETag і умовні запити (ЛР3, завдання 7): оптимістичне блокування через If-Match
import { createHash } from "node:crypto";
import { PreconditionFailedError } from "../../utils/errors.js";

// Слабкий валідатор: хеш JSON-представлення ресурсу
export function etagOf(record) {
  const hash = createHash("sha1").update(JSON.stringify(record)).digest("base64url");
  return `W/"${hash.slice(0, 16)}"`;
}

// Перевірка If-Match перед зміною: якщо ресурс змінився, відповідь 412
export function checkIfMatch(req, current) {
  const header = req.get("If-Match");
  if (!header) return; // заголовок необов'язковий: без нього зміна безумовна
  if (header.trim() === "*") return;
  const tags = header.split(",").map((t) => t.trim().replace(/^W\//, ""));
  const actual = etagOf(current).replace(/^W\//, "");
  if (!tags.includes(actual)) throw new PreconditionFailedError();
}
