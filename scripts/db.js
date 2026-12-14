// Керування базою даних: node scripts/db.js <migrate|rollback|rollback-all|seed|reset|status>
import knex from "knex";
import knexConfig from "../knexfile.js";

const command = process.argv[2] ?? "status";
const db = knex(knexConfig);

try {
  switch (command) {
    case "migrate": {
      const [batch, list] = await db.migrate.latest();
      console.log(list.length ? `Застосовано (пакет ${batch}): ${list.join(", ")}` : "Схема актуальна");
      break;
    }
    case "rollback": {
      const [batch, list] = await db.migrate.rollback();
      console.log(list.length ? `Скасовано (пакет ${batch}): ${list.join(", ")}` : "Нічого скасовувати");
      break;
    }
    case "down": { // скасувати лише останню міграцію
      const [, list] = await db.migrate.down();
      console.log(`Скасовано: ${list.join(", ") || "нічого"}`);
      break;
    }
    case "rollback-all":
      await db.migrate.rollback(undefined, true);
      console.log("Скасовано всі міграції");
      break;
    case "seed":
      await db.seed.run();
      console.log("Початкові дані завантажено");
      break;
    case "reset":
      await db.migrate.rollback(undefined, true);
      console.log("Міграції:", (await db.migrate.latest())[1].join(", "));
      await db.seed.run();
      console.log("Початкові дані завантажено");
      break;
    case "status": {
      const [done, pending] = await db.migrate.list();
      console.log("Застосовані:", done.map((m) => m.name).join(", ") || "–");
      console.log("Очікують:", pending.map((m) => m.file).join(", ") || "–");
      break;
    }
    default:
      console.error(`Невідома команда ${command}`);
      process.exitCode = 2;
  }
} catch (err) {
  console.error(`Помилка: ${err.message}`);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
