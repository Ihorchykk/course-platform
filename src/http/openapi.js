// Специфікація OpenAPI 3.1, згенерована з тих самих декларативних схем (ЛР3, завдання 8)
import { schemas } from "../models/schemas.js";
import { DEFAULT_SORT, RANGE_FILTERS } from "../models/variant.js";

const TITLES = {
  teachers: "Викладачі", courses: "Курси", students: "Студенти", enrollments: "Записи на курси",
};

const EXAMPLES = {
  teachers: {
    fullName: "Коваленко Олена Петрівна", email: "o.kovalenko@univ.edu.ua",
    department: "Кафедра програмної інженерії", position: "доцент",
  },
  courses: {
    code: "TRPP-301", title: "Технології розробки програмних платформ", credits: 5,
    semester: 5, teacherId: 1, maxStudents: 30, hours: 150,
  },
  students: {
    fullName: "Петренко Андрій", email: "a.petrenko@stud.univ.ua", group: "КН-31",
    year: 3, scholarship: false,
  },
  enrollments: { studentId: 1, courseId: 2, enrolledAt: "2026-09-01", grade: 88 },
};

// Правило поля моделі -> JSON Schema
function jsonSchema(rule) {
  const s = {};
  switch (rule.type) {
    case "string":
      s.type = "string";
      if (rule.min !== undefined) s.minLength = rule.min;
      if (rule.max !== undefined) s.maxLength = rule.max;
      if (rule.pattern) s.pattern = rule.pattern.source;
      if (rule.pattern?.source.includes("@")) s.format = "email";
      break;
    case "integer":
    case "number":
      s.type = rule.type;
      if (rule.min !== undefined) s.minimum = rule.min;
      if (rule.max !== undefined) s.maximum = rule.max;
      break;
    case "boolean":
      s.type = "boolean";
      break;
    case "enum":
      s.type = "string";
      s.enum = rule.values.map(String);
      break;
    case "date":
      s.type = "string";
      s.format = "date";
      break;
    case "array":
      s.type = "array";
      s.items = jsonSchema(rule.items);
      if (rule.min !== undefined) s.minItems = rule.min;
      if (rule.max !== undefined) s.maxItems = rule.max;
      if (rule.unique !== false) s.uniqueItems = true;
      break;
    default:
      break;
  }
  if (rule.ref) s.description = `id запису в ${rule.ref}`;
  if (rule.unique && rule.type !== "array") s.description = "унікальне значення";
  if (rule.nullable) s.type = [s.type, "null"];
  return s;
}

function inputSchema(entity) {
  const fields = schemas[entity];
  return {
    type: "object",
    additionalProperties: false,
    required: Object.entries(fields).filter(([, r]) => r.required).map(([f]) => f),
    properties: Object.fromEntries(Object.entries(fields).map(([f, r]) => [f, jsonSchema(r)])),
    example: EXAMPLES[entity],
  };
}

const problem = (description) => ({
  description,
  content: { "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } } },
});
const json = (schema, description = "Успіх", example) => ({
  description,
  content: { "application/json": { schema, ...(example ? { example } : {}) } },
});
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const PROBLEMS = {
  400: problem("Запит не відповідає схемі"),
  404: problem("Ресурс не знайдено"),
  409: problem("Є залежні записи"),
  412: problem("ETag не збігається з If-Match"),
  422: problem("Порушено правила предметної області"),
  429: problem("Забагато запитів"),
};
const pick = (...codes) => Object.fromEntries(codes.map((c) => [c, PROBLEMS[c]]));

function listParameters(entity) {
  const params = [
    { name: "page", in: "query", schema: { type: "integer", minimum: 1, default: 1 } },
    { name: "limit", in: "query", schema: { type: "integer", minimum: 1, maximum: 100, default: 10 } },
    {
      name: "sort",
      in: "query",
      description: "Поля через кому; мінус – спадання. Приклад: semester,-credits",
      schema: { type: "string", default: DEFAULT_SORT[entity] ?? "id" },
    },
  ];
  for (const [field, rule] of Object.entries(schemas[entity])) {
    if (rule.type === "array") continue;
    params.push({
      name: field,
      in: "query",
      description: rule.type === "string" ? "входження без урахування регістру" : "рівність; null – значення відсутнє",
      schema: { type: "string" },
    });
  }
  for (const field of RANGE_FILTERS[entity] ?? []) {
    params.push({ name: `${field}_min`, in: "query", description: `${field} не менше`, schema: { type: "number" } });
    params.push({ name: `${field}_max`, in: "query", description: `${field} не більше`, schema: { type: "number" } });
  }
  if (entity === "courses") {
    params.push({ name: "teacher", in: "query", description: "курси викладача за частиною ПІБ", schema: { type: "string" } });
  }
  return params;
}

// operationId: getCourses, postCourses, getCoursesById, getCoursesByIdGrades ...
function withOperationIds(paths) {
  for (const [route, item] of Object.entries(paths)) {
    const name = route.split("/").filter(Boolean)
      .map((p) => (p.startsWith("{") ? "ById" : p[0].toUpperCase() + p.slice(1).replace(/[^\w]/g, "")))
      .join("");
    for (const method of ["get", "post", "put", "patch", "delete"]) {
      if (item[method]) item[method].operationId ??= `${method}${name}`;
    }
  }
  return paths;
}

export function buildOpenApi() {
  const paths = {
    "/health": {
      get: { tags: ["Службові"], summary: "Стан сервера", security: [], responses: { 200: json({ type: "object" }), ...pick(429) } },
    },
    "/stats": {
      get: { tags: ["Службові"], summary: "Статистика", responses: { 200: json({ type: "object" }), ...pick(429) } },
    },
  };
  const components = {
    schemas: {
      Problem: {
        type: "object",
        description: "RFC 9457 Problem Details",
        properties: {
          type: { type: "string" },
          title: { type: "string" },
          status: { type: "integer" },
          detail: { type: "string" },
          instance: { type: "string" },
          requestId: { type: "string" },
          errors: { type: "array", items: { type: "string" } },
        },
        required: ["type", "title", "status"],
      },
      Meta: {
        type: "object",
        properties: {
          total: { type: "integer" }, page: { type: "integer" }, limit: { type: "integer" }, pages: { type: "integer" },
        },
      },
      GradeStats: {
        type: "object",
        properties: {
          courseId: { type: "integer" },
          code: { type: "string" },
          enrolled: { type: "integer" },
          graded: { type: "integer" },
          ungraded: { type: "integer" },
          avg: { type: ["number", "null"] },
          min: { type: ["integer", "null"] },
          max: { type: ["integer", "null"] },
          median: { type: ["number", "null"] },
          ects: { type: "object", additionalProperties: { type: "integer" } },
        },
      },
    },
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
    parameters: {
      Id: { name: "id", in: "path", required: true, schema: { type: "integer", minimum: 1 } },
      IfMatch: {
        name: "If-Match", in: "header", required: false,
        description: "ETag, отриманий з GET; за розбіжності – 412", schema: { type: "string" },
      },
    },
  };

  for (const entity of Object.keys(schemas)) {
    const Name = entity[0].toUpperCase() + entity.slice(1, -1);
    components.schemas[`${Name}Input`] = inputSchema(entity);
    const input = inputSchema(entity);
    components.schemas[Name] = {
      type: "object",
      properties: { id: { type: "integer", minimum: 1 }, ...input.properties },
      required: ["id", ...input.required],
    };
    const item = json({ type: "object", properties: { data: ref(Name) } }, "Успіх",
      { data: { id: 1, ...EXAMPLES[entity] } });
    const tags = [TITLES[entity]];
    const body = { required: true, content: { "application/json": { schema: ref(`${Name}Input`), example: EXAMPLES[entity] } } };
    paths[`/${entity}`] = {
      get: {
        tags, summary: `Список: ${TITLES[entity].toLowerCase()}`, parameters: listParameters(entity),
        responses: {
          200: json({ type: "object", properties: { data: { type: "array", items: ref(Name) }, meta: ref("Meta") } }),
          ...pick(400, 429),
        },
      },
      post: {
        tags, summary: "Створити", requestBody: body,
        responses: {
          201: { ...item, description: "Створено; заголовок Location містить адресу ресурсу", headers: { Location: { schema: { type: "string" } } } },
          ...pick(400, 422),
        },
      },
    };
    paths[`/${entity}/{id}`] = {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      get: {
        tags, summary: "Отримати за id",
        responses: { 200: { ...item, headers: { ETag: { schema: { type: "string" } } } }, ...pick(400, 404) },
      },
      put: {
        tags, summary: "Повна заміна", parameters: [{ $ref: "#/components/parameters/IfMatch" }], requestBody: body,
        responses: { 200: item, ...pick(400, 404, 412, 422) },
      },
      patch: {
        tags, summary: "Часткова зміна", parameters: [{ $ref: "#/components/parameters/IfMatch" }],
        requestBody: { required: true, content: { "application/json": { schema: { type: "object", minProperties: 1 } } } },
        responses: { 200: item, ...pick(400, 404, 412, 422) },
      },
      delete: {
        tags, summary: "Видалити", parameters: [{ $ref: "#/components/parameters/IfMatch" }],
        responses: { 204: { description: "Видалено" }, ...pick(404, 409, 412) },
      },
    };
  }

  paths["/courses/{id}/grades"] = {
    parameters: [{ $ref: "#/components/parameters/Id" }],
    get: {
      tags: [TITLES.courses],
      summary: "Статистика оцінок курсу (варіант 3)",
      description: "Кількість записів, оцінених і неоцінених, середня, мінімальна, максимальна оцінка, медіана і розподіл за шкалою ECTS",
      responses: {
        200: json({ type: "object", properties: { data: ref("GradeStats") } }, "Успіх", {
          data: {
            courseId: 2, code: "DB-201", enrolled: 3, graded: 3, ungraded: 0, avg: 84.7, min: 74, max: 92, median: 88,
            ects: { A: 1, B: 1, C: 1, D: 0, E: 0, FX: 0, F: 0 },
          },
        }),
        ...pick(400, 404),
      },
    },
  };

  // #region auth-paths (ЛР4)
  const tokens = {
    type: "object",
    properties: {
      user: { type: "object" },
      accessToken: { type: "string" },
      refreshToken: { type: "string" },
      tokenType: { type: "string", enum: ["Bearer"] },
      expiresIn: { type: "string" },
    },
  };
  const unauthorized = problem("Немає токена або він недійсний");
  const forbidden = problem("Недостатньо прав");
  const body = (schema, example) => ({
    required: true, content: { "application/json": { schema, ...(example ? { example } : {}) } },
  });
  const refreshBody = body({ type: "object", required: ["refreshToken"], properties: { refreshToken: { type: "string" } } });
  Object.assign(paths, {
    "/auth/login": {
      post: {
        tags: ["Автентифікація"], summary: "Вхід: пара токенів", security: [],
        requestBody: body({
          type: "object", required: ["email", "password"],
          properties: { email: { type: "string" }, password: { type: "string", format: "password" } },
        }, { email: "admin@univ.edu.ua", password: "ваш-пароль-2026" }),
        responses: { 200: json({ type: "object", properties: { data: tokens } }), 401: unauthorized, ...pick(400, 429) },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["Автентифікація"], summary: "Ротація токена оновлення", security: [], requestBody: refreshBody,
        responses: { 200: json({ type: "object", properties: { data: tokens } }), 401: unauthorized, ...pick(400) },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["Автентифікація"], summary: "Вихід: відкликання токена оновлення", security: [], requestBody: refreshBody,
        responses: { 204: { description: "Токен відкликано" }, ...pick(400) },
      },
    },
    "/auth/me": {
      get: { tags: ["Автентифікація"], summary: "Поточний користувач", responses: { 200: json({ type: "object" }), 401: unauthorized } },
    },
    "/users": {
      get: { tags: ["Автентифікація"], summary: "Користувачі (admin)", responses: { 200: json({ type: "object" }), 401: unauthorized, 403: forbidden } },
      post: {
        tags: ["Автентифікація"],
        summary: "Створити користувача (admin)",
        description: "Вимоги до пароля (варіант 3): щонайменше 12 символів, літера й цифра",
        requestBody: body({
          type: "object", required: ["email", "password", "role"],
          properties: {
            email: { type: "string", format: "email" },
            password: { type: "string", minLength: 12 },
            role: { type: "string", enum: ["admin", "teacher", "student"] },
            teacherId: { type: "integer" },
            studentId: { type: "integer" },
          },
        }),
        responses: { 201: json({ type: "object" }, "Створено"), 401: unauthorized, 403: forbidden, ...pick(400, 422) },
      },
    },
    "/courses/{id}/enrollments": {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      post: {
        tags: [TITLES.courses],
        summary: "Запис на курс (admin – будь-якого студента, student – себе)",
        requestBody: body({ type: "object", properties: { studentId: { type: "integer" } } }, { studentId: 2 }),
        responses: { 201: json({ type: "object" }, "Створено"), 401: unauthorized, 403: forbidden, ...pick(400, 404, 422) },
      },
    },
    "/courses/{id}/restore": {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      post: {
        tags: [TITLES.courses], summary: "Відновити архівний курс (admin, варіант 3)",
        responses: { 200: json({ type: "object" }), 401: unauthorized, 403: forbidden, ...pick(404, 409) },
      },
    },
    "/enrollments/{id}/grade": {
      parameters: [{ $ref: "#/components/parameters/Id" }],
      patch: {
        tags: [TITLES.enrollments], summary: "Виставити оцінку (викладач – лише на власних курсах)",
        requestBody: body({ type: "object", required: ["grade"], properties: { grade: { type: ["integer", "null"], minimum: 0, maximum: 100 } } }, { grade: 90 }),
        responses: { 200: json({ type: "object" }), 401: unauthorized, 403: forbidden, ...pick(400, 404) },
      },
    },
    "/my/courses": {
      get: { tags: [TITLES.enrollments], summary: "Мої курси (student)", responses: { 200: json({ type: "object" }), 401: unauthorized, 403: forbidden } },
    },
  });
  paths["/courses/{id}"].delete.summary = "М'яке видалення: архівування курсу разом із записами (варіант 3)";
  // #endregion

  return {
    openapi: "3.1.0",
    info: {
      title: "Платформа обліку навчальних курсів – API",
      version: "1.0.0",
      description: "REST API наскрізного проєкту (варіант 3). Помилки – у форматі RFC 9457.",
      license: { name: "MIT", identifier: "MIT" },
    },
    servers: [{ url: "/api" }],
    tags: Object.entries(TITLES).map(([entity, name]) => ({ name, description: `Ресурс /${entity}` }))
      .concat({ name: "Службові", description: "Стан сервера і статистика" },
        { name: "Автентифікація", description: "Вхід, токени, користувачі" }),
    // ЛР4: усі маршрути, крім позначених security: [], потребують JWT
    security: [{ bearerAuth: [] }],
    paths: withOperationIds(paths),
    components,
  };
}
