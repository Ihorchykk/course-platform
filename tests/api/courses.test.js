// Інтеграційні тести ресурсу курсів і прав доступу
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

describe("читання курсів", () => {
  it("повертає список з метаданими пагінації і фільтром", async () => {
    const res = await request(app).get("/api/courses?semester=7&sort=-credits").set(bearer(tokens.student));
    expect(res.status).toBe(200);
    expect(res.body.data.map((c) => c.code)).toEqual(["ML-402", "SEC-401"]);
    expect(res.body.meta).toEqual({ total: 2, page: 1, limit: 10, pages: 1 });
  });

  it("фільтрує курси викладача за частиною ПІБ (варіант 3)", async () => {
    const res = await request(app).get("/api/courses").query({ teacher: "мельник", sort: "code" })
      .set(bearer(tokens.teacher));
    expect(res.body.data.map((c) => c.code)).toEqual(["ALG-101", "DB-201", "ML-402"]);
  });

  it("повертає 401 без токена із заголовком WWW-Authenticate", async () => {
    const res = await request(app).get("/api/courses");
    expect(res.status).toBe(401);
    expect(res.headers["www-authenticate"]).toMatch(/Bearer/);
    expect(res.headers["content-type"]).toMatch(/application\/problem\+json/);
  });

  it("повертає 404 у форматі RFC 9457 для неіснуючого курсу", async () => {
    const res = await request(app).get("/api/courses/999").set(bearer(tokens.admin));
    expect(res.status).toBe(404);
    expect(res.body).toMatchObject({ status: 404, title: "Ресурс не знайдено", instance: "/api/courses/999" });
  });

  it("повертає 400 для некоректних параметрів запиту", async () => {
    const res = await request(app).get("/api/courses?page=0&foo=1").set(bearer(tokens.admin));
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining(["query.page: не менше 1", "query.foo: невідомий параметр запиту"]));
  });

  it("статистика оцінок курсу (вкладений ресурс варіанта 3)", async () => {
    const res = await request(app).get("/api/courses/2/grades").set(bearer(tokens.teacher));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ code: "DB-201", enrolled: 3, graded: 3, avg: 84.7, min: 74, max: 92 });
    const missing = await request(app).get("/api/courses/999/grades").set(bearer(tokens.admin));
    expect(missing.status).toBe(404);
  });
});

describe("зміна даних і права доступу", () => {
  const newCourse = {
    code: "QA-501", title: "Забезпечення якості ПЗ", credits: 4, semester: 6, teacherId: 3, maxStudents: 1, hours: 120,
  };

  it("забороняє студенту створювати курси", async () => {
    const res = await request(app).post("/api/courses").set(bearer(tokens.student)).send(newCourse);
    expect(res.status).toBe(403);
  });

  it("повертає 400 з переліком помилок для некоректного тіла", async () => {
    const res = await request(app).post("/api/courses").set(bearer(tokens.admin)).send({ code: "bad", credits: 99 });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual(expect.arrayContaining([
      "body.code: неправильний формат", "body.title: обов'язкове поле", "body.credits: не більше 10",
      "body.hours: обов'язкове поле",
    ]));
  });

  it("дозволяє адміністратору створити курс: 201 і Location", async () => {
    const res = await request(app).post("/api/courses").set(bearer(tokens.admin)).send(newCourse);
    expect(res.status).toBe(201);
    expect(res.headers.location).toBe(`/api/courses/${res.body.data.id}`);
    expect(res.body.data).toMatchObject({ ...newCourse, archivedAt: null });
  });

  it("повертає 422 для дубліката коду без урахування регістру", async () => {
    const res = await request(app).post("/api/courses").set(bearer(tokens.admin)).send({ ...newCourse, code: "QA-501" });
    expect(res.status).toBe(422);
    expect(res.body.errors[0]).toMatch(/code: значення "QA-501" вже існує/);
  });

  it("не допускає перевищення кількості місць", async () => {
    const { body } = await request(app).get("/api/courses?code=QA-501").set(bearer(tokens.admin));
    const url = `/api/courses/${body.data[0].id}/enrollments`;
    const enroll = (studentId) => request(app).post(url).set(bearer(tokens.admin)).send({ studentId });
    const first = await enroll(2);
    const second = await enroll(3);
    expect(first.status).toBe(201);
    expect(second.status).toBe(422);
    expect(second.body.errors[0]).toMatch(/заповнений/);
  });

  it("повертає 409 під час видалення викладача з курсами", async () => {
    const res = await request(app).delete("/api/teachers/2").set(bearer(tokens.admin));
    expect(res.status).toBe(409);
    expect(res.body.errors).toEqual(["courses.teacherId: записів – 3"]);
  });

  it("ETag і If-Match: другий клієнт отримує 412 після зміни ресурсу першим", async () => {
    const get = await request(app).get("/api/courses/3").set(bearer(tokens.admin));
    const etag = get.headers.etag;
    const first = await request(app).patch("/api/courses/3").set(bearer(tokens.admin))
      .set("If-Match", etag).send({ maxStudents: 36 });
    const second = await request(app).patch("/api/courses/3").set(bearer(tokens.admin))
      .set("If-Match", etag).send({ maxStudents: 37 });
    expect(first.status).toBe(200);
    expect(second.status).toBe(412);
  });

  it("PUT замінює курс повністю", async () => {
    const res = await request(app).put("/api/courses/7").set(bearer(tokens.admin)).send({
      code: "OS-203", title: "Операційні системи", credits: 5, semester: 4, teacherId: 5, maxStudents: 40, hours: 150,
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ credits: 5, hours: 150 });
  });
});
