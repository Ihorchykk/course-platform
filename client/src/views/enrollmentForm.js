// Форма створення і редагування запису на курс. Обмеження полів повторюють схему
// сервера (required, min, max), помилки 400 і 422 відображаються біля полів
import { h, errorBox, fieldErrors } from "../dom.js";
import { apiFetch, session } from "../api.js";
import { navigate } from "../router.js";
import { loadLookups } from "./enrollmentsView.js";

const today = () => new Date().toISOString().slice(0, 10);

export async function enrollmentForm({ match, signal }) {
  const id = match[0] ? Number(match[0]) : null;
  const role = session.user?.role;
  const gradeOnly = role === "teacher"; // викладач змінює лише оцінку
  try {
    const [lookups, current] = await Promise.all([
      loadLookups(signal),
      id ? apiFetch(`/enrollments/${id}`, { signal }).then((r) => r.data) : null,
    ]);
    const record = current ?? { studentId: "", courseId: "", enrolledAt: today(), grade: null };
    const errorsOf = {};
    const field = (name, label, control) => {
      errorsOf[name] = h("div", { class: "field-error", id: `${name}-error`, "aria-live": "polite" });
      control.setAttribute("aria-describedby", `${name}-error`);
      return h("div", { class: "field" }, h("label", { for: name }, label), control, errorsOf[name]);
    };
    const general = h("div");

    const form = h("form", {
      class: "card narrow",
      novalidate: false,
      async onSubmit(event) {
        event.preventDefault();
        for (const box of Object.values(errorsOf)) box.replaceChildren();
        general.replaceChildren();
        const values = Object.fromEntries(new FormData(form));
        const grade = values.grade === "" || values.grade === undefined ? null : Number(values.grade);
        try {
          if (gradeOnly) {
            await apiFetch(`/enrollments/${id}/grade`, { method: "PATCH", body: { grade } });
          } else {
            const body = {
              studentId: Number(values.studentId),
              courseId: Number(values.courseId),
              enrolledAt: values.enrolledAt,
              grade,
            };
            await apiFetch(id ? `/enrollments/${id}` : "/enrollments",
              { method: id ? "PATCH" : "POST", body });
          }
          navigate("/enrollments");
        } catch (err) {
          // помилки сервера – біля відповідних полів форми
          const { byField, general: rest } = fieldErrors(err);
          for (const [name, messages] of Object.entries(byField)) {
            if (errorsOf[name]) errorsOf[name].replaceChildren(messages.join("; "));
            else rest.push(`${name}: ${messages.join("; ")}`);
          }
          general.replaceChildren(errorBox({ message: err.message, errors: rest }));
        }
      },
    },
    h("h1", {}, id ? `Запис #${id}` : "Новий запис на курс"),
    field("studentId", "Студент", h("select", { id: "studentId", name: "studentId", required: true, disabled: gradeOnly },
      h("option", { value: "" }, "— оберіть —"),
      lookups.students.map((s) => h("option", { value: s.id, selected: s.id === record.studentId }, `${s.fullName} (${s.group})`)))),
    field("courseId", "Курс", h("select", { id: "courseId", name: "courseId", required: true, disabled: gradeOnly },
      h("option", { value: "" }, "— оберіть —"),
      lookups.courses.map((c) => h("option", { value: c.id, selected: c.id === record.courseId }, `${c.code} ${c.title}`)))),
    field("enrolledAt", "Дата запису", h("input", {
      id: "enrolledAt", name: "enrolledAt", type: "date", required: true, value: record.enrolledAt, disabled: gradeOnly,
    })),
    field("grade", "Оцінка (0–100, порожньо – без оцінки)", h("input", {
      id: "grade", name: "grade", type: "number", min: 0, max: 100, step: 1, value: record.grade ?? "",
    })),
    general,
    h("div", { class: "row" },
      h("button", { type: "submit" }, "Зберегти"),
      h("a", { class: "button secondary", href: "#/enrollments" }, "Скасувати")));
    return form;
  } catch (err) {
    if (err.name === "AbortError") return null;
    return errorBox(err);
  }
}
