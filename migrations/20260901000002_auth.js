// Міграція 2: користувачі і токени оновлення

export async function up(knex) {
  await knex.schema.createTable("users", (t) => {
    t.increments("id");
    t.string("email", 254).notNullable();
    t.string("passwordHash", 100).notNullable(); // лише хеш bcrypt, ніколи не пароль
    t.string("role", 10).notNullable().checkIn(["admin", "teacher", "student"]);
    t.integer("teacherId").nullable().references("id").inTable("teachers").onDelete("SET NULL");
    t.integer("studentId").nullable().references("id").inTable("students").onDelete("SET NULL");
    t.integer("failedLogins").notNullable().defaultTo(0);
    t.string("lockedUntil", 30).nullable();
    t.string("createdAt", 30).notNullable();
  });
  await knex.raw("CREATE UNIQUE INDEX ux_users_email ON users (email COLLATE NOCASE)");

  await knex.schema.createTable("refresh_tokens", (t) => {
    t.increments("id");
    t.integer("userId").notNullable().references("id").inTable("users").onDelete("CASCADE");
    t.string("tokenHash", 64).notNullable().unique(); // SHA-256 непрозорого токена
    t.string("expiresAt", 30).notNullable();
    t.string("revokedAt", 30).nullable();
    t.integer("replacedBy").nullable();
    t.string("createdAt", 30).notNullable();
    t.index(["userId"]);
  });
}

export async function down(knex) {
  await knex.schema.dropTableIfExists("refresh_tokens");
  await knex.schema.dropTableIfExists("users");
}
