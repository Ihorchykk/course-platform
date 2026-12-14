// Маршрути API: автентифікація, службові маршрути, ресурси сутностей,
// вкладені ресурси і матриця доступу ролей (ЛР4, рис. 4.2)
import { Router } from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import * as service from "../../services/entityService.js";
import * as auth from "../../services/authService.js";
import { entityRouter } from "./entityRouter.js";
import { validate } from "../middleware/validate.js";
import { authenticate, authorize } from "../middleware/auth.js";
import { etagOf } from "../middleware/etag.js";
import { idParams } from "../schemas.js";
import { config } from "../../config.js";
import { db } from "../../db/knex.js";
import { TooManyRequestsError } from "../../utils/errors.js";

const ADMIN = authorize("admin");
const STAFF = authorize("admin", "teacher");
const ANY = authorize("admin", "teacher", "student");

// #region access-matrix
// Матриця доступу: операція -> ролі. Право власника запису перевіряє сервіс
export const ACCESS = {
  teachers: { read: ANY, create: ADMIN, update: ADMIN, remove: ADMIN },
  courses: { read: ANY, create: ADMIN, update: ADMIN, remove: ADMIN },
  students: { read: STAFF, create: ADMIN, update: ADMIN, remove: ADMIN },
  enrollments: { read: ANY, create: ADMIN, update: ADMIN, remove: ADMIN },
};
// #endregion

const credentials = z.strictObject({
  email: z.string({ error: "очікується рядок" }).trim().min(3).max(254),
  password: z.string({ error: "очікується рядок" }).min(1, "обов'язкове поле").max(200),
});
const refreshBody = z.strictObject({ refreshToken: z.string().min(20).max(200) });
const newUser = z.strictObject({
  email: z.email("неправильний формат").max(254),
  password: z.string({ error: "обов'язкове поле" }),
  role: z.enum(["admin", "teacher", "student"], { error: "допустимі значення: admin, teacher, student" }),
  teacherId: z.number().int().min(1).optional(),
  studentId: z.number().int().min(1).optional(),
});

function authRouter() {
  const router = Router();
  // Захист від підбору пароля: окремий суворіший ліміт на вхід
  const loginLimit = rateLimit({
    windowMs: 60_000,
    limit: config.loginRateLimit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_req, _res, next) => next(new TooManyRequestsError()),
  });
  router.post("/login", loginLimit, validate({ body: credentials }), async (req, res) => {
    res.json({ data: await auth.login(req.valid.body.email, req.valid.body.password) });
  });
  router.post("/refresh", validate({ body: refreshBody }), async (req, res) => {
    res.json({ data: await auth.refresh(req.valid.body.refreshToken) });
  });
  router.post("/logout", validate({ body: refreshBody }), async (req, res) => {
    await auth.logout(req.valid.body.refreshToken);
    res.status(204).end();
  });
  router.get("/me", authenticate, async (req, res) => {
    res.json({ data: await auth.me(req.user.id) });
  });
  return router;
}

export function apiRouter() {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({ status: "ok", uptime: Math.round(process.uptime()), time: new Date().toISOString() });
  });
  // Готовність (ЛР5, завдання 10): перевірка з'єднання з базою даних для HEALTHCHECK
  router.get("/ready", async (_req, res) => {
    try {
      await db.raw("select 1 from users limit 1");
      res.json({ status: "ready" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });
  router.use("/auth", authRouter());

  // Усі наступні маршрути – лише з токеном доступу
  router.use(authenticate);

  router.get("/stats", ANY, async (_req, res) => {
    res.json({ data: await service.stats() });
  });

  // Користувачі – лише адміністратор
  router.get("/users", ADMIN, async (_req, res) => res.json({ data: await auth.listUsers() }));
  router.post("/users", ADMIN, validate({ body: newUser }), async (req, res) => {
    const user = await auth.createUser(req.valid.body);
    res.status(201).location(`/api/users/${user.id}`).json({ data: user });
  });
  router.delete("/users/:id", ADMIN, validate({ params: idParams }), async (req, res) => {
    await auth.deleteUser(req.valid.params.id);
    res.status(204).end();
  });

  // Варіант 3, ЛР3 завдання 6: статистика оцінок курсу
  router.get("/courses/:id/grades", STAFF, validate({ params: idParams }), async (req, res) => {
    res.json({ data: await service.courseGrades(req.valid.params.id, { user: req.user }) });
  });
  // Запис на курс: адміністратор – будь-якого студента, студент – себе
  router.post("/courses/:id/enrollments", authorize("admin", "student"), validate({
    params: idParams,
    body: z.strictObject({ studentId: z.number().int().min(1).optional() }),
  }), async (req, res) => {
    const record = await service.enroll(req.valid.params.id, req.valid.body.studentId, { user: req.user });
    res.status(201).location(`/api/enrollments/${record.id}`).set("ETag", etagOf(record))
      .json({ data: record });
  });
  // Варіант 3: відновлення архівного курсу (DELETE /courses/{id} – м'яке видалення)
  router.post("/courses/:id/restore", ADMIN, validate({ params: idParams }), async (req, res) => {
    res.json({ data: await service.restoreCourse(req.valid.params.id, { user: req.user }) });
  });
  // Оцінка: викладач – лише на власних курсах
  router.patch("/enrollments/:id/grade", STAFF, validate({
    params: idParams,
    body: z.strictObject({
      grade: z.number({ error: "очікується ціле число" }).int().min(0, "не менше 0").max(100, "не більше 100").nullable(),
    }),
  }), async (req, res) => {
    const record = await service.setGrade(req.valid.params.id, req.valid.body.grade, { user: req.user });
    res.set("ETag", etagOf(record)).json({ data: record });
  });
  // «Мої курси» студента
  router.get("/my/courses", authorize("student"), async (req, res) => {
    res.json({ data: await service.myCourses(req.user) });
  });

  for (const [entity, guards] of Object.entries(ACCESS)) {
    router.use(`/${entity}`, entityRouter(entity, guards));
  }

  // Тимчасовий маршрут для демонстрації відповіді 500 (ЛР3, завдання 4)
  if (config.enableTestRoutes) {
    router.get("/test/error", () => {
      throw new Error("Тестова внутрішня помилка: секретні деталі не мають потрапити клієнту");
    });
  }
  return router;
}


