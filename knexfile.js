// Конфігурація Knex для SQLite (better-sqlite3)
import { config } from "./src/config.js";

// Ключ сортування з урахуванням української абетки: SQLite порівнює рядки за кодами
// символів, тому «І», «Ї», «Є», «Ґ» опинилися б не на своїх місцях
const ALPHABET = "абвгґдеєжзиіїйклмнопрстуфхцчшщьюя";
export function ukKey(value) {
  if (value === null || value === undefined) return null;
  let key = "";
  for (const ch of String(value).toLocaleLowerCase("uk")) {
    const i = ALPHABET.indexOf(ch);
    key += i === -1 ? ch : String.fromCharCode(0x400 + i);
  }
  return key;
}

export default {
  client: "better-sqlite3",
  connection: { filename: config.dbFile },
  useNullAsDefault: true,
  migrations: { directory: "./migrations", loadExtensions: [".js"] },
  seeds: { directory: "./seeds", loadExtensions: [".js"] },
  pool: {
    min: 1,
    max: 1,
    // Виконується для кожного нового з'єднання
    afterCreate(conn, done) {
      conn.pragma("foreign_keys = ON"); // за замовчуванням FK у SQLite вимкнені
      if (config.dbFile !== ":memory:") conn.pragma("journal_mode = WAL"); // читачі не блокують записувача
      conn.pragma("busy_timeout = 5000"); // очікування блокування замість помилки
      // Вбудована функція lower() змінює регістр лише латиниці
      conn.function("ulower", { deterministic: true },
        (value) => (value === null ? null : String(value).toLocaleLowerCase("uk")));
      conn.function("uk_key", { deterministic: true }, ukKey);
      done();
    },
  },
};
