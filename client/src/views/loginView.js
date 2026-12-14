// Вхід користувача
import { h, errorBox } from "../dom.js";
import { login } from "../api.js";

export function loginView({ onLogin }) {
  const message = h("div");
  const email = h("input", { type: "email", name: "email", required: true, autocomplete: "username", id: "email" });
  const password = h("input", {
    type: "password", name: "password", required: true, autocomplete: "current-password", id: "password",
  });
  const form = h("form", {
    class: "card narrow",
    async onSubmit(event) {
      event.preventDefault();
      message.replaceChildren();
      try {
        const user = await login(email.value.trim(), password.value);
        onLogin(user);
      } catch (err) {
        message.replaceChildren(errorBox(err));
      }
    },
  },
  h("h1", {}, "Вхід"),
  h("label", { for: "email" }, "Email"), email,
  h("label", { for: "password" }, "Пароль"), password,
  message,
  h("button", { type: "submit" }, "Увійти"));
  return form;
}
