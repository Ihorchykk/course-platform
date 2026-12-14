// Ресурс варіанта 3: записи на курс. Список з пагінацією, фільтрами і сортуванням.
// Параметри зберігаються у фрагменті URI – працюють кнопки «назад» і «вперед»
import { h, errorBox } from "../dom.js";
import { apiFetch, session } from "../api.js";
import { navigate } from "../router.js";

const FILTERS = ["courseId", "studentId", "grade_min", "grade_max", "grade", "sort", "page"];

export async function loadLookups(signal) {
  const [courses, students] = await Promise.all([
    apiFetch("/courses?limit=100&sort=code", { signal }),
    apiFetch("/students?limit=100&sort=fullName", { signal }),
  ]);
  return {
    courses: courses.data,
    students: students.data,
    courseById: new Map(courses.data.map((c) => [c.id, c])),
    studentById: new Map(students.data.map((s) => [s.id, s])),
  };
}

const select = (name, label, options, value) => h("label", {}, label,
  h("select", { name },
    h("option", { value: "" }, "усі"),
    options.map(([v, text]) => h("option", { value: v, selected: String(v) === String(value) }, text))));

export async function enrollmentsView({ params, signal }) {
  const role = session.user?.role;
  const query = new URLSearchParams(Object.entries(params).filter(([k, v]) => FILTERS.includes(k) && v !== ""));
  if (!query.has("limit")) query.set("limit", "10");
  try {
    const [{ data, meta }, lookups] = await Promise.all([
      apiFetch(`/enrollments?${query}`, { signal }),
      loadLookups(signal),
    ]);

    const filters = h("form", {
      class: "filters",
      onSubmit(event) {
        event.preventDefault();
        const form = Object.fromEntries(new FormData(event.target));
        if (form.ungraded) {
          form.grade = "null";
          delete form.grade_min;
          delete form.grade_max;
        }
        delete form.ungraded;
        navigate("/enrollments", { ...form, page: 1 });
      },
    },
    select("courseId", "Курс", lookups.courses.map((c) => [c.id, `${c.code} ${c.title}`]), params.courseId),
    select("studentId", "Студент", lookups.students.map((s) => [s.id, s.fullName]), params.studentId),
    h("label", {}, "Оцінка від", h("input", { type: "number", name: "grade_min", min: 0, max: 100, value: params.grade_min ?? "" })),
    h("label", {}, "до", h("input", { type: "number", name: "grade_max", min: 0, max: 100, value: params.grade_max ?? "" })),
    h("label", { class: "inline" }, h("input", { type: "checkbox", name: "ungraded", checked: params.grade === "null" }), "без оцінки"),
    select("sort", "Сортування", [["-enrolledAt", "новіші"], ["enrolledAt", "старіші"], ["-grade", "оцінка ↓"], ["grade", "оцінка ↑"]], params.sort),
    h("button", { type: "submit" }, "Застосувати"),
    h("button", { type: "button", class: "secondary", onClick: () => navigate("/enrollments") }, "Скинути"));

    const message = h("div");
    async function remove(record) {
      // eslint-disable-next-line no-alert
      if (!window.confirm(`Видалити запис #${record.id}?`)) return;
      try {
        await apiFetch(`/enrollments/${record.id}`, { method: "DELETE" });
        navigate("/enrollments", { ...params, t: Date.now() });
      } catch (err) {
        message.replaceChildren(errorBox(err));
      }
    }

    const rows = data.map((e) => {
      const course = lookups.courseById.get(e.courseId);
      const student = lookups.studentById.get(e.studentId);
      return h("tr", {},
        h("td", {}, e.id),
        h("td", {}, student?.fullName ?? `#${e.studentId}`),
        h("td", {}, course ? `${course.code} ${course.title}` : `#${e.courseId}`),
        h("td", {}, e.enrolledAt),
        h("td", { class: e.grade === null ? "muted" : "" }, e.grade ?? "–"),
        h("td", { class: "actions" },
          role === "admin" || role === "teacher"
            ? h("a", { href: `#/enrollments/${e.id}/edit` }, role === "admin" ? "Змінити" : "Оцінка")
            : null,
          role === "admin" ? h("button", { class: "link danger", onClick: () => remove(e) }, "Видалити") : null));
    });

    const page = meta.page;
    const pager = h("nav", { class: "pager", "aria-label": "Сторінки" },
      h("button", { disabled: page <= 1, onClick: () => navigate("/enrollments", { ...params, page: page - 1 }) }, "← Попередня"),
      h("span", {}, `сторінка ${page} з ${meta.pages} · записів: ${meta.total}`),
      h("button", { disabled: page >= meta.pages, onClick: () => navigate("/enrollments", { ...params, page: page + 1 }) }, "Наступна →"));

    return h("section", {},
      h("div", { class: "title-row" }, h("h1", {}, "Записи на курси"),
        role === "admin" ? h("a", { class: "button", href: "#/enrollments/new" }, "+ Новий запис") : null),
      filters, message,
      data.length === 0
        ? h("p", { class: "muted" }, "Записів не знайдено")
        : h("table", { class: "table" },
          h("thead", {}, h("tr", {}, ["#", "Студент", "Курс", "Дата запису", "Оцінка", ""].map((t) => h("th", {}, t)))),
          h("tbody", {}, rows)),
      pager);
  } catch (err) {
    if (err.name === "AbortError") return null;
    return errorBox(err);
  }
}
