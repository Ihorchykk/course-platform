// Список курсів (усі ролі). Використовується в експерименті з XSS (ЛР5, завдання 8)
import { h, errorBox } from "../dom.js";
import { apiFetch } from "../api.js";

// ЕКСПЕРИМЕНТ: true – назва курсу виводиться через innerHTML (небезпечно!).
// Залишати false; змінити лише тимчасово для демонстрації атаки
const UNSAFE_INNER_HTML = false;

function titleCell(title) {
  const cell = h("td");
  if (UNSAFE_INNER_HTML) cell.innerHTML = title; // вразливість: розмітка виконується
  else cell.append(document.createTextNode(title)); // безпечно: лише текст
  return cell;
}

export async function coursesView({ signal }) {
  try {
    const { data, meta } = await apiFetch("/courses?limit=100&sort=semester,code", { signal });
    return h("section", {},
      h("h1", {}, "Курси"),
      h("table", { class: "table" },
        h("thead", {}, h("tr", {}, ["Код", "Назва", "Кредити", "Семестр", "Години", "Місць"]
          .map((t) => h("th", {}, t)))),
        h("tbody", {}, data.map((c) => h("tr", {},
          h("td", {}, c.code), titleCell(c.title), h("td", {}, c.credits),
          h("td", {}, c.semester), h("td", {}, c.hours), h("td", {}, c.maxStudents))))),
      h("p", { class: "muted" }, `Усього курсів: ${meta.total}`));
  } catch (err) {
    if (err.name === "AbortError") return null;
    return errorBox(err);
  }
}
