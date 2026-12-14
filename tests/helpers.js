// Спільні засоби інтеграційних тестів: база в пам'яті з міграціями і початковими даними
import request from "supertest";
import { db } from "../src/db/knex.js";
import { createApp } from "../src/http/app.js";

export const PASSWORD = process.env.SEED_PASSWORD;
export const USERS = {
  admin: "admin@univ.edu.ua",
  teacher: "o.kovalenko@univ.edu.ua", // викладач курсів TRPP-301 і OOP-102
  student: "a.petrenko@stud.univ.ua", // студент id=1
};

export async function setupDb() {
  await db.migrate.latest();
  await db.seed.run();
}

export async function loginAll(app) {
  const tokens = {};
  for (const [role, email] of Object.entries(USERS)) {
    const res = await request(app).post("/api/auth/login").send({ email, password: PASSWORD });
    tokens[role] = res.body.data.accessToken;
    tokens[`${role}Refresh`] = res.body.data.refreshToken;
  }
  return tokens;
}

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

export { request, db, createApp };
