// Демонстрація SQL-ін'єкції та її нейтралізації (ЛР4, п. 3.6 і завдання 11).
// Окрема база в пам'яті: робоча база не змінюється
import Database from "better-sqlite3";

const db = new Database(":memory:");
db.exec(`
  CREATE TABLE users (id INTEGER PRIMARY KEY, email TEXT, role TEXT, passwordHash TEXT);
  INSERT INTO users (email, role, passwordHash) VALUES
    ('admin@univ.edu.ua', 'admin', '$2b$12$secret-hash-admin'),
    ('a.petrenko@stud.univ.ua', 'student', '$2b$12$secret-hash-student');
  CREATE TABLE courses (id INTEGER PRIMARY KEY, code TEXT, title TEXT);
  INSERT INTO courses (code, title) VALUES ('DB-201', 'Бази даних'), ('WEB-202', 'Веб-технології');
`);

function run(title, sql, params = []) {
  try {
    const rows = db.prepare(sql).all(...params);
    console.log(`  ${title}: ${sql}`);
    console.log(`    знайдено записів: ${rows.length}`, rows.map((r) => Object.values(r).join(" ")));
  } catch (err) {
    console.log(`  ${title}: ${sql}`);
    console.log(`    помилка: ${err.message}`);
  }
}

const cases = [
  {
    vector: "WHERE (обхід умови)",
    input: "' OR '1'='1",
    unsafe: (v) => `SELECT id, email, role FROM users WHERE email = '${v}'`,
    safe: ["SELECT id, email, role FROM users WHERE email = ?", (v) => [v]],
  },
  {
    vector: "UNION SELECT (витягання даних іншої таблиці)",
    input: "zzz' UNION SELECT id, email, passwordHash FROM users --",
    unsafe: (v) => `SELECT id, code, title FROM courses WHERE code = '${v}'`,
    safe: ["SELECT id, code, title FROM courses WHERE code = ?", (v) => [v]],
  },
  {
    vector: "LIKE (символи шаблону)",
    input: "%",
    unsafe: (v) => `SELECT id, code FROM courses WHERE title LIKE '%${v}%'`,
    // значення параметризоване, а % і _ екрановано: шукається буквальний символ %
    safe: ["SELECT id, code FROM courses WHERE title LIKE ? ESCAPE '\\'",
      (v) => [`%${v.replace(/[\\%_]/g, (c) => `\\${c}`)}%`]],
  },
  {
    vector: "ORDER BY (ідентифікатор не параметризується)",
    input: "(CASE WHEN (SELECT substr(passwordHash,1,1) FROM users WHERE role='admin')='$' THEN code ELSE title END)",
    unsafe: (v) => `SELECT id, code FROM courses ORDER BY ${v}`,
    // захист – білий список полів: невідоме значення замінюється полем за замовчуванням
    safe: [null, (v) => {
      const allowed = ["id", "code", "title"];
      const field = allowed.includes(v) ? v : "id";
      return `SELECT id, code FROM courses ORDER BY ${field}`;
    }],
  },
];

for (const c of cases) {
  console.log(`\n${c.vector}\n  Введене значення: ${c.input}`);
  run("Конкатенація", c.unsafe(c.input));
  if (c.safe[0]) run("Параметр", c.safe[0], c.safe[1](c.input));
  else run("Білий список", c.safe[1](c.input));
}
