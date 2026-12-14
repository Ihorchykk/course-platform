// Єдиний екземпляр Knex для застосунку
import knex from "knex";
import knexConfig from "../../knexfile.js";

export const db = knex(knexConfig);

export async function closeDb() {
  await db.destroy();
}
