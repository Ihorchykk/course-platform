// Точка входу клієнта: сеанс, меню за роллю, маршрути
import { h, mount } from "./dom.js";
import { session, logout, restoreSession } from "./api.js";
import { startRouter, navigate } from "./router.js";
import { loginView } from "./views/loginView.js";
import { coursesView } from "./views/coursesView.js";
import { enrollmentsView } from "./views/enrollmentsView.js";
import { enrollmentForm } from "./views/enrollmentForm.js";
import { myCoursesView } from "./views/myCoursesView.js";

const app = document.querySelector("#app");
const nav = document.querySelector("#nav");
const sessionBox = document.querySelector("#session");

const ROLE_NAMES = { admin: "адміністратор", teacher: "викладач", student: "студент" };
const home = (user) => (user?.role === "student" ? "/my" : "/enrollments");

// Елементи, недоступні ролі, не показуються, але право перевіряє сервер
const routes = [
  { pattern: /^\/login$/, view: () => loginView({ onLogin: (user) => navigate(home(user)) }), public: true },
  { pattern: /^\/courses$/, view: coursesView, roles: ["admin", "teacher", "student"] },
  { pattern: /^\/enrollments$/, view: enrollmentsView, roles: ["admin", "teacher"] },
  { pattern: /^\/enrollments\/new$/, view: enrollmentForm, roles: ["admin"] },
  { pattern: /^\/enrollments\/(\d+)\/edit$/, view: enrollmentForm, roles: ["admin", "teacher"] },
  { pattern: /^\/my$/, view: myCoursesView, roles: ["student"] },
];

function renderChrome(user) {
  const links = user ? [
    user.role !== "student" ? h("a", { href: "#/enrollments" }, "Записи на курси") : null,
    user.role === "student" ? h("a", { href: "#/my" }, "Мої курси") : null,
    h("a", { href: "#/courses" }, "Курси"),
  ] : [];
  mount(nav, links.filter(Boolean));
  mount(sessionBox, user
    ? [h("span", { class: "muted" }, `${user.email} (${ROLE_NAMES[user.role]})`),
      h("button", { class: "secondary", onClick: async () => { await logout(); navigate("/login"); } }, "Вийти")]
    : []);
}

session.onChange((user) => {
  renderChrome(user);
  // сеанс завершився (наприклад, токен оновлення відкликано) – на сторінку входу
  if (!user && !location.hash.startsWith("#/login")) navigate("/login");
});

async function render(route, context) {
  const user = session.user;
  if (!route.public && !user) {
    navigate("/login");
    return;
  }
  if (route.roles && !route.roles.includes(user.role)) {
    navigate(home(user));
    return;
  }
  const rerender = () => handle();
  app.setAttribute("aria-busy", "true");
  const node = await route.view({ ...context, rerender });
  app.removeAttribute("aria-busy");
  if (node && !context.signal.aborted) mount(app, node);
}

const handle = startRouter(routes, {
  render,
  fallback: () => navigate(session.user ? home(session.user) : "/login"),
});

// Відновлення сеансу після перезавантаження сторінки без повторного введення пароля
await restoreSession();
renderChrome(session.user);
handle();
