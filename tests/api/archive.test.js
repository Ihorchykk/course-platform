// Варіант 3: м'яке видалення (архівування) курсу разом із записами в одній транзакції
// і правило «архівні курси бачить лише адміністратор»
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { setupDb, loginAll, bearer, request, db, createApp } from "../helpers.js";
import { archiveCourse } from "../../src/services/entityService.js";

let app;
let tokens;
beforeAll(async () => {
  await setupDb();
  app = createApp();
  tokens = await loginAll(app);
});
afterAll(() => db.destroy());

describe("архівування курсу", () => {
  it("штучна помилка на останньому кроці не залишає змін у базі", async () => {
    await expect(archiveCourse(1, { failAfterEnrollments: true })).rejects.toThrow(/Штучна помилка/);
    const course = await db("courses").where({ id: 1 }).first();
    const archived = await db("enrollments").where({ courseId: 1 }).whereNotNull("archivedAt");
    expect(course.archivedAt).toBeNull();
    expect(archived).toHaveLength(0);
  });

  it("DELETE архівує курс разом із записами: 204", async () => {
    const res = await request(app).delete("/api/courses/8").set(bearer(tokens.admin));
    expect(res.status).toBe(204);
    const course = await db("courses").where({ id: 8 }).first();
    const records = await db("enrollments").where({ courseId: 8 });
    expect(course.archivedAt).not.toBeNull();
    expect(records.length).toBeGreaterThan(0);
    expect(records.every((e) => e.archivedAt === course.archivedAt)).toBe(true);
  });

  it("архівний курс бачить лише адміністратор", async () => {
    const student = await request(app).get("/api/courses/8").set(bearer(tokens.student));
    const admin = await request(app).get("/api/courses/8").set(bearer(tokens.admin));
    const list = await request(app).get("/api/courses?limit=100").set(bearer(tokens.teacher));
    expect(student.status).toBe(403);
    expect(admin.status).toBe(200);
    expect(list.body.data.some((c) => c.id === 8)).toBe(false);
  });

  it("повторне архівування дає 409, відновлення повертає курс", async () => {
    const again = await request(app).delete("/api/courses/8").set(bearer(tokens.admin));
    expect(again.status).toBe(409);
    const restore = await request(app).post("/api/courses/8/restore").set(bearer(tokens.admin));
    expect(restore.status).toBe(200);
    expect(restore.body.data.archivedAt).toBeNull();
  });
});
