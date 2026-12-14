// «Мої курси» студента і запис на доступні курси (сценарій варіанта 3)
import { h, errorBox } from "../dom.js";
import { apiFetch } from "../api.js";

export async function myCoursesView({ signal, rerender }) {
  try {
    const [{ data: mine }, { data: courses }] = await Promise.all([
      apiFetch("/my/courses", { signal }),
      apiFetch("/courses?limit=100&sort=semester,code", { signal }),
    ]);
    const enrolled = new Set(mine.map((m) => m.courseId));
    const message = h("div");

    async function enroll(course) {
      message.replaceChildren();
      try {
        await apiFetch(`/courses/${course.id}/enrollments`, { method: "POST", body: {} });
        rerender();
      } catch (err) {
        message.replaceChildren(errorBox(err));
      }
    }

    return h("section", {},
      h("h1", {}, "Мої курси"),
      mine.length === 0
        ? h("p", { class: "muted", "data-testid": "my-empty" }, "Ви ще не записані на жоден курс")
        : h("table", { class: "table", "data-testid": "my-courses" },
          h("thead", {}, h("tr", {}, ["Код", "Назва", "Викладач", "Кредити", "Дата запису", "Оцінка"].map((t) => h("th", {}, t)))),
          h("tbody", {}, mine.map((m) => h("tr", {},
            h("td", {}, m.code), h("td", {}, m.title), h("td", {}, m.teacher), h("td", {}, m.credits),
            h("td", {}, m.enrolledAt), h("td", {}, m.grade ?? "–"))))),
      h("h2", {}, "Доступні курси"),
      message,
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, ["Код", "Назва", "Семестр", "Кредити", ""].map((t) => h("th", {}, t)))),
        h("tbody", {}, courses.filter((c) => !enrolled.has(c.id)).map((c) => h("tr", {},
          h("td", {}, c.code), h("td", {}, c.title), h("td", {}, c.semester), h("td", {}, c.credits),
          h("td", {}, h("button", { onClick: () => enroll(c), "data-course": c.code }, "Записатися")))))));
  } catch (err) {
    if (err.name === "AbortError") return null;
    return errorBox(err);
  }
}
