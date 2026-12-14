// Міграція 1: таблиці предметної області, обмеження цілісності, індекси, тригер.
// Поля варіанта 3: courses.hours (30–240), students.scholarship (boolean)

export async function up(knex) {
  await knex.schema.createTable("teachers", (t) => {
    t.increments("id");
    t.string("fullName", 100).notNullable();
    t.string("email", 254).notNullable();
    t.string("department", 100).notNullable();
    t.string("position", 50).nullable();
  });

  await knex.schema.createTable("courses", (t) => {
    t.increments("id");
    t.string("code", 10).notNullable();
    t.string("title", 150).notNullable();
    t.integer("credits").notNullable().checkBetween([1, 10]);
    t.integer("semester").notNullable().checkBetween([1, 8]);
    t.integer("teacherId").notNullable()
      .references("id").inTable("teachers").onDelete("RESTRICT");
    t.integer("maxStudents").notNullable().checkBetween([1, 500]);
    t.integer("hours").notNullable().checkBetween([30, 240]); // варіант 3
    t.index(["teacherId"]);
  });

  await knex.schema.createTable("students", (t) => {
    t.increments("id");
    t.string("fullName", 100).notNullable();
    t.string("email", 254).notNullable();
    t.string("group", 10).notNullable();
    t.integer("year").notNullable().checkBetween([1, 6]);
    t.boolean("scholarship").notNullable().defaultTo(false).checkIn([0, 1]); // варіант 3
    t.index(["group"]);
  });

  await knex.schema.createTable("enrollments", (t) => {
    t.increments("id");
    t.integer("studentId").notNullable()
      .references("id").inTable("students").onDelete("RESTRICT");
    t.integer("courseId").notNullable()
      .references("id").inTable("courses").onDelete("RESTRICT");
    t.string("enrolledAt", 10).notNullable();
    t.integer("grade").nullable().checkBetween([0, 100]);
    t.unique(["studentId", "courseId"]); // студент записується на курс один раз
    t.index(["courseId"]);
  });

  // Унікальність email і коду без урахування регістру (COLLATE NOCASE);
  // у текст SQL підставляються лише константи коду, а не дані користувача
  for (const [table, column] of [["teachers", "email"], ["students", "email"],
    ["courses", "code"]]) {
    await knex.raw(`CREATE UNIQUE INDEX ux_${table}_${column}
      ON ${table} (${column} COLLATE NOCASE)`);
  }

  // Правило «кількість записів не перевищує maxStudents» на рівні бази даних
  await knex.raw(`
    CREATE TRIGGER trg_enrollments_capacity
    BEFORE INSERT ON enrollments
    WHEN (SELECT COUNT(*) FROM enrollments WHERE courseId = NEW.courseId)
      >= (SELECT maxStudents FROM courses WHERE id = NEW.courseId)
    BEGIN
      SELECT RAISE(ABORT, 'course_full');
    END`);
}

export async function down(knex) {
  await knex.raw("DROP TRIGGER IF EXISTS trg_enrollments_capacity");
  await knex.schema.dropTableIfExists("enrollments");
  await knex.schema.dropTableIfExists("students");
  await knex.schema.dropTableIfExists("courses");
  await knex.schema.dropTableIfExists("teachers");
}
