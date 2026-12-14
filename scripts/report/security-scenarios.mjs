// Сценарії перевірки безпеки ЛР4 для звіту: node scripts/report/security-scenarios.mjs matrix|archive|auth
// Потрібні запущений сервер (npm run dev) і свіжа база (npm run db:reset); SEED_PASSWORD – з .env
try { process.loadEnvFile(".env"); } catch {}
// Для режиму auth (багато входів) запускайте сервер з LOGIN_RATE_LIMIT=100
const B = process.env.API_URL ?? "http://127.0.0.1:3000/api";
const PW = process.env.SEED_PASSWORD;
const call = async (method, path, { token, body, headers = {} } = {}) => {
  const res = await fetch(B + path, { method, headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let json = null; try { json = JSON.parse(text); } catch {}
  return { status: res.status, json, headers: res.headers };
};
const login = async (email, password = PW) => (await call("POST", "/auth/login", { body: { email, password } }));
const T = {
  admin: (await login("admin@univ.edu.ua")).json.data.accessToken,
  teacher: (await login("o.kovalenko@univ.edu.ua")).json.data.accessToken,
  student: (await login("a.petrenko@stud.univ.ua")).json.data.accessToken,
};
const mode = process.argv[2];
if (mode === "matrix") {
  const cases = [
    ["–", "GET /courses", "GET", "/courses", null, 401],
    ["student", "GET /courses", "GET", "/courses", null, 200],
    ["student", "GET /students", "GET", "/students", null, 403],
    ["teacher", "GET /students", "GET", "/students", null, 200],
    ["student", "POST /courses", "POST", "/courses", { code: "QA-501", title: "Якість ПЗ", credits: 4, semester: 6, teacherId: 3, maxStudents: 20, hours: 120 }, 403],
    ["teacher", "POST /courses", "POST", "/courses", { code: "QA-501", title: "Якість ПЗ", credits: 4, semester: 6, teacherId: 3, maxStudents: 20, hours: 120 }, 403],
    ["admin", "POST /courses", "POST", "/courses", { code: "QA-501", title: "Якість ПЗ", credits: 4, semester: 6, teacherId: 3, maxStudents: 20, hours: 120 }, 201],
    ["teacher", "PATCH /enrollments/1/grade (свій курс TRPP-301)", "PATCH", "/enrollments/1/grade", { grade: 90 }, 200],
    ["teacher", "PATCH /enrollments/2/grade (чужий курс DB-201)", "PATCH", "/enrollments/2/grade", { grade: 90 }, 403],
    ["student", "PATCH /enrollments/1/grade", "PATCH", "/enrollments/1/grade", { grade: 100 }, 403],
    ["student", "GET /my/courses", "GET", "/my/courses", null, 200],
    ["teacher", "GET /my/courses", "GET", "/my/courses", null, 403],
    ["student", "GET /users", "GET", "/users", null, 403],
    ["admin", "GET /users", "GET", "/users", null, 200],
    ["teacher", "DELETE /courses/2", "DELETE", "/courses/2", null, 403],
  ];
  console.log("роль     | операція                                        | очікувано | фактично");
  for (const [role, label, m, p, body, exp] of cases) {
    const r = await call(m, p, { token: T[role], body });
    console.log(`${role.padEnd(8)} | ${label.padEnd(47)} | ${String(exp).padEnd(9)} | ${r.status}${r.status === exp ? " ✓" : " ✗"}`);
  }
}
if (mode === "archive") {
  let r = await call("DELETE", "/courses/3", { token: T.admin });
  console.log("admin DELETE /courses/3 →", r.status, JSON.stringify(r.json?.data ?? r.json));
  r = await call("GET", "/enrollments?courseId=3", { token: T.admin });
  console.log("записи курсу 3 (admin):", r.json.data.map((e) => `id=${e.id} archivedAt=${e.archivedAt}`).join("; "));
  r = await call("GET", "/courses/3", { token: T.admin });
  console.log("admin GET /courses/3 →", r.status, "archivedAt =", r.json.data.archivedAt);
  r = await call("GET", "/courses/3", { token: T.student });
  console.log("student GET /courses/3 →", r.status, r.json.detail);
  r = await call("GET", "/courses", { token: T.student });
  console.log("student GET /courses → total =", r.json.meta.total, "(архівний курс приховано)");
  r = await call("GET", "/courses", { token: T.admin });
  console.log("admin GET /courses → total =", r.json.meta.total);
  r = await call("POST", "/courses/3/restore", { token: T.admin });
  console.log("admin POST /courses/3/restore →", r.status, JSON.stringify(r.json?.data?.report ?? r.json?.data?.archivedAt ?? r.json));
  r = await call("GET", "/courses/3", { token: T.student });
  console.log("student GET /courses/3 →", r.status);
}
if (mode === "auth") {
  let r = await login("nobody@univ.edu.ua", "Wrong-Password-1");
  console.log("неіснуючий email →", r.status, r.json.detail);
  r = await login("a.petrenko@stud.univ.ua", "Wrong-Password-1");
  console.log("невірний пароль  →", r.status, r.json.detail);
  r = await call("GET", "/auth/me", { token: T.student });
  console.log("GET /auth/me →", r.status, JSON.stringify(r.json.data ?? r.json));
  const bad = ["short1", "abcdefghijklmn", "123456789012345", "student.new@stud.univ.ua"];
  for (const pw of bad) {
    r = await call("POST", "/users", { token: T.admin, body: { email: "student.new@stud.univ.ua", password: pw, role: "student", studentId: 5 } });
    console.log(`POST /users пароль "${pw}" →`, r.status, (r.json.errors ?? [r.json.detail]).join("; "));
  }
  r = await call("POST", "/users", { token: T.admin, body: { email: "student.new@stud.univ.ua", password: "Novyi-Parol-2026", role: "student", studentId: 5 } });
  console.log('POST /users пароль "Novyi-Parol-2026" →', r.status, JSON.stringify(r.json.data));
  // refresh rotation + reuse
  const s = (await login("o.kovalenko@univ.edu.ua")).json.data;
  const r1 = await call("POST", "/auth/refresh", { body: { refreshToken: s.refreshToken } });
  console.log("refresh (легітимний) →", r1.status, "новий токен:", r1.json.data.refreshToken !== s.refreshToken);
  const r2 = await call("POST", "/auth/refresh", { body: { refreshToken: s.refreshToken } });
  console.log("refresh старим (викраденим) токеном →", r2.status, r2.json.detail);
  const r3 = await call("POST", "/auth/refresh", { body: { refreshToken: r1.json.data.refreshToken } });
  console.log("refresh новим токеном після виявлення →", r3.status, "(усі токени відкликано)");
  // alg none
  const [h, p] = T.admin.split(".");
  const none = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url") + "." + p + ".";
  r = await call("GET", "/users", { token: none });
  console.log("токен з alg=none →", r.status, r.json.detail);
  r = await call("GET", "/courses");
  console.log("без токена →", r.status, "WWW-Authenticate:", r.headers.get("www-authenticate"));
  // lockout
  for (let i = 1; i <= 5; i++) { r = await login("a.petrenko@stud.univ.ua", "Wrong-Password-" + i); }
  console.log("5 невдалих спроб → остання", r.status);
  r = await login("a.petrenko@stud.univ.ua");
  console.log("6-та спроба з ПРАВИЛЬНИМ паролем →", r.status, r.json.detail);
}
