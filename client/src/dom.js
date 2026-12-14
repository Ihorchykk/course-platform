// Безпечне створення елементів DOM. Текст додається як текстовий вузол,
// тому HTML-розмітка в даних відображається як текст і не виконується (XSS)
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith("on") && typeof value === "function") {
      element.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === "value") {
      element.value = String(value);
    } else {
      element.setAttribute(key, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    const node = child instanceof Node
      ? child
      : document.createTextNode(String(child));
    element.append(node);
  }
  return element;
}

export function mount(container, ...nodes) {
  container.replaceChildren(...nodes.flat());
}

export function errorBox(error) {
  const details = error.errors?.length
    ? h("ul", {}, error.errors.map((text) => h("li", {}, text)))
    : null;
  const title = h("strong", {}, error.message);
  return h("div", { class: "alert", role: "alert" }, title, details);
}

// Розкладає помилки сервера «body.grade: не більше 100» / «grade: ...» за полями форми
export function fieldErrors(error) {
  const byField = {};
  const general = [];
  for (const text of error.errors ?? []) {
    const match = text.match(/^(?:body\.)?(\w+): (.+)$/);
    if (match) (byField[match[1]] ??= []).push(match[2]);
    else general.push(text);
  }
  return { byField, general };
}
