// Тести автентифікації: однакові відповіді, блокування, ротація токенів, підробка токена
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { setupDb, bearer, request, db, createApp, PASSWORD, USERS } from "../helpers.js";

let app;
beforeAll(async () => {
  await setupDb();
  app = createApp();
});
afterAll(() => db.destroy());

const login = (email, password) => request(app).post("/api/auth/login").send({ email, password });

describe("автентифікація", () => {
  it("у базі зберігаються лише хеші паролів", async () => {
    const users = await db("users").select("passwordHash");
    expect(users.every((u) => u.passwordHash.startsWith("$2") && u.passwordHash !== PASSWORD)).toBe(true);
  });

  it("однакова відповідь для неіснуючого email і невірного пароля", async () => {
    const unknown = await login("nobody@univ.edu.ua", "Wrong-Password-1");
    const wrong = await login(USERS.admin, "Wrong-Password-1");
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.detail).toBe(wrong.body.detail);
  });

  it("блокує обліковий запис після п'яти невдалих спроб", async () => {
    for (let i = 0; i < 5; i += 1) await login(USERS.teacher, "Wrong-Password-1");
    const res = await login(USERS.teacher, PASSWORD);
    expect(res.status).toBe(401);
  });

  it("повертає профіль поточного користувача", async () => {
    const { body } = await login(USERS.student, PASSWORD);
    const me = await request(app).get("/api/auth/me").set(bearer(body.data.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.data).toMatchObject({ email: USERS.student, role: "student", studentId: 1 });
  });

  it("повторне використання токена оновлення відкликає всі токени користувача", async () => {
    const { body } = await login(USERS.admin, PASSWORD);
    const stolen = body.data.refreshToken;
    const legit = await request(app).post("/api/auth/refresh").send({ refreshToken: stolen });
    expect(legit.status).toBe(200);
    const reuse = await request(app).post("/api/auth/refresh").send({ refreshToken: stolen });
    expect(reuse.status).toBe(401);
    const afterTheft = await request(app).post("/api/auth/refresh").send({ refreshToken: legit.body.data.refreshToken });
    expect(afterTheft.status).toBe(401);
  });

  it("відхиляє токен без підпису (alg: none)", async () => {
    const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const token = `${part({ alg: "none", typ: "JWT" })}.${part({ sub: "1", role: "admin" })}.`;
    const res = await request(app).get("/api/students").set(bearer(token));
    expect(res.status).toBe(401);
  });

  it("адміністратор створює користувача з перевіркою вимог до пароля", async () => {
    const { body } = await login(USERS.admin, PASSWORD);
    const weak = await request(app).post("/api/users").set(bearer(body.data.accessToken))
      .send({ email: "m.ivanenko@stud.univ.ua", password: "коротко", role: "student", studentId: 2 });
    expect(weak.status).toBe(422);
    const ok = await request(app).post("/api/users").set(bearer(body.data.accessToken))
      .send({ email: "m.ivanenko@stud.univ.ua", password: "Studentka-2026", role: "student", studentId: 2 });
    expect(ok.status).toBe(201);
    expect(ok.body.data).not.toHaveProperty("passwordHash");
  });
});

describe("службові маршрути і помилки", () => {
  it("health доступний без токена", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.headers["x-request-id"]).toBeDefined();
    expect(res.headers["content-security-policy"]).toMatch(/script-src 'self'/);
  });

  it("невідомий маршрут – 404, некоректний JSON – 400, завелике тіло – 413", async () => {
    const { body } = await login(USERS.student, PASSWORD);
    expect((await request(app).get("/api/nope")).status).toBe(401); // спершу автентифікація
    expect((await request(app).get("/api/nope").set(bearer(body.data.accessToken))).status).toBe(404);
    const bad = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{bad");
    expect(bad.status).toBe(400);
    const big = await request(app).post("/api/auth/login").send({ email: "a".repeat(200_000), password: "x" });
    expect(big.status).toBe(413);
  });

  it("специфікація OpenAPI містить маршрути варіанта", async () => {
    const res = await request(app).get("/api/openapi.json");
    expect(res.body.openapi).toBe("3.1.0");
    expect(res.body.paths).toHaveProperty("/courses/{id}/grades");
  });
});
