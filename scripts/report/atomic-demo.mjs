// ЛР4, завдання 6: штучна помилка на останньому кроці архівування не залишає змін у базі
// Запуск з кореня проєкту: node scripts/report/atomic-demo.mjs
const svc = await import(process.cwd() + "/src/services/entityService.js");
const { db } = await import(process.cwd() + "/src/db/knex.js");
const count = async () => ({
  courseArchived: (await db("courses").where({ id: 3 }).first()).archivedAt,
  activeEnrollments: (await db("enrollments").where({ courseId: 3 }).whereNull("archivedAt").count({ n: "*" }))[0].n,
});
console.log("до:", await count());
try { await svc.archiveCourse(3, { failAfterEnrollments: true }); } catch (e) { console.log("помилка:", e.message); }
console.log("після збою:", await count());
await db.destroy();
