// Міграція варіанта 3: стовпець archivedAt – м'яке видалення курсів і записів на курс.
// Запис не видаляється фізично: archivedAt зберігає час архівування (NULL – активний)

export async function up(knex) {
  await knex.schema.alterTable("courses", (t) => {
    t.string("archivedAt", 30).nullable();
  });
  await knex.schema.alterTable("enrollments", (t) => {
    t.string("archivedAt", 30).nullable();
  });
  // Більшість запитів фільтрує лише активні записи
  await knex.raw("CREATE INDEX ix_courses_archived ON courses (archivedAt)");
  await knex.raw("CREATE INDEX ix_enrollments_archived ON enrollments (archivedAt)");
}

export async function down(knex) {
  // DROP COLUMN без перестворення таблиці (SQLite >= 3.35): тригер і індекси зберігаються.
  // Стовпець з індексом видалити не можна, тому спочатку видаляємо індекси
  await knex.raw("DROP INDEX IF EXISTS ix_enrollments_archived");
  await knex.raw("DROP INDEX IF EXISTS ix_courses_archived");
  await knex.raw("ALTER TABLE enrollments DROP COLUMN archivedAt");
  await knex.raw("ALTER TABLE courses DROP COLUMN archivedAt");
}
