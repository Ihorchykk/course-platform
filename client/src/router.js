// Хеш-маршрутизація: фрагмент після # не надсилається на сервер, тому сервер
// не потребує налаштувань для маршрутів клієнта
let controller = null;

export function parseHash(hash = location.hash) {
  const [path, query = ""] = hash.replace(/^#/, "").split("?");
  return { path: path || "/", params: Object.fromEntries(new URLSearchParams(query)) };
}

export function navigate(path, params = {}) {
  const clean = Object.entries(params).filter(([, v]) => v !== "" && v !== undefined && v !== null);
  const query = new URLSearchParams(clean).toString();
  location.hash = query ? `${path}?${query}` : path;
}

// routes: [{ pattern: /^\/enrollments\/(\d+)$/, view, roles }]
export function startRouter(routes, { render, fallback }) {
  async function handle() {
    controller?.abort(); // скасовуємо запити попереднього представлення
    controller = new AbortController();
    const { path, params } = parseHash();
    for (const route of routes) {
      const match = path.match(route.pattern);
      if (match) {
        await render(route, { params, match: match.slice(1), signal: controller.signal });
        return;
      }
    }
    fallback();
  }
  window.addEventListener("hashchange", handle);
  return handle;
}
