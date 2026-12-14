// Інтеграційні тести ресурсу варіанта 3 – записи на курси
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { setupDb, loginAll, bearer, request, db, createApp } from "../helpers.js";

let app;
let tokens;
beforeAll(async () => {
  await setupDb();
  app = createApp();
  tokens = await loginAll(app);
});
afterAll(() => db.destroy());

describe("записи на курси", () => {
  it("сортування за замовчуванням -enrolledAt і діапазон grade_min/grade_max", async () => {
    const res = await request(app).get("/api/enrollments?grade_min=80&grade_max=95&limit=100").set(bearer(tokens.admin));
    expect(res.status).toBe(200);
    const grades = res.body.data.map((e) => e.grade);
    expect(grades.every((g) => g >= 80 && g <= 95)).toBe(true);
    const dates = res.body.data.map((e) => e.enrolledAt);
    expect(dates).toEqual(dates.toSorted().toReversed());
    expect(res.body.meta.total).toBe(grades.length);
  });

  it("студент бачить лише власні записи", async () => {
    const res = await request(app).get("/api/enrollments?limit=100").set(bearer(tokens.student));
    expect(res.body.data.every((e) => e.studentId === 1)).toBe(true);
    const foreign = await request(app).get("/api/enrollments/4").set(bearer(tokens.student));
    expect(foreign.status).toBe(403);
  });

  it("студенту заборонено список студентів", async () => {
    const res = await request(app).get("/api/students").set(bearer(tokens.student));
    expect(res.status).toBe(403);
  });

  it("дозволяє викладачу змінювати оцінки лише на власних курсах", async () => {
    const own = await request(app).patch("/api/enrollments/1/grade")
      .set(bearer(tokens.teacher)).send({ grade: 90 });
    const foreign = await request(app).patch("/api/enrollments/2/grade")
      .set(bearer(tokens.teacher)).send({ grade: 90 });
    expect(own.status).toBe(200);
    expect(own.body.data.grade).toBe(90);
    expect(foreign.status).toBe(403);
  });

  it("студент записується на курс і бачить його в «Мої курси»", async () => {
    const res = await request(app).post("/api/courses/4/enrollments").set(bearer(tokens.student)).send({});
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ studentId: 1, courseId: 4, grade: null });
    const mine = await request(app).get("/api/my/courses").set(bearer(tokens.student));
    expect(mine.body.data.map((c) => c.code)).toContain("OOP-102");
  });

  it("студент не може записати іншого студента", async () => {
    const res = await request(app).post("/api/courses/5/enrollments").set(bearer(tokens.student)).send({ studentId: 2 });
    expect(res.status).toBe(403);
  });

  it("повторний запис на той самий курс дає 422", async () => {
    const res = await request(app).post("/api/enrollments").set(bearer(tokens.admin))
      .send({ studentId: 1, courseId: 2, enrolledAt: "2026-09-20", grade: null });
    expect(res.status).toBe(422);
    expect(res.body.errors).toContain("студент уже записаний на цей курс");
  });

  it("адміністратор видаляє запис: 204, потім 404", async () => {
    const del = await request(app).delete("/api/enrollments/24").set(bearer(tokens.admin));
    expect(del.status).toBe(204);
    const get = await request(app).get("/api/enrollments/24").set(bearer(tokens.admin));
    expect(get.status).toBe(404);
  });
});
