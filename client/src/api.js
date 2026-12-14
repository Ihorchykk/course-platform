// Клієнт API: заголовок авторизації, автоматичне оновлення токена (рис. 5.2),
// перетворення відповідей RFC 9457 на ApiError
const REFRESH_KEY = "course-platform.refresh";

let accessToken = null; // лише в пам'яті сторінки
let refreshing = null; // спільний проміс оновлення для паралельних запитів
let onSessionChange = () => {};

export class ApiError extends Error {
  constructor({ title, detail, status, errors }) {
    super(detail ?? title ?? `HTTP ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.errors = errors ?? [];
  }
}

export const session = {
  user: null,
  get refreshToken() { return sessionStorage.getItem(REFRESH_KEY); },
  onChange(callback) { onSessionChange = callback; },
};

function store(data) {
  accessToken = data?.accessToken ?? null;
  session.user = data?.user ?? null;
  if (data?.refreshToken) sessionStorage.setItem(REFRESH_KEY, data.refreshToken);
  else sessionStorage.removeItem(REFRESH_KEY);
  onSessionChange(session.user);
}

// Повертає true, якщо отримано нову пару токенів
async function refreshTokens() {
  const refreshToken = session.refreshToken;
  if (!refreshToken) return false;
  const res = await fetch("/api/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ refreshToken }),
  });
  if (!res.ok) {
    store(null); // токен оновлення недійсний – сеанс завершено
    return false;
  }
  store((await res.json()).data);
  return true;
}

// #region api-fetch
export async function apiFetch(path, { method = "GET", body, signal, headers = {} } = {}) {
  const send = () => fetch(`/api${path}`, {
    method,
    signal, // скасування запиту під час переходу на інше представлення
    headers: {
      Accept: "application/json",
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  let res = await send();
  if (res.status === 401 && !path.startsWith("/auth/")) {
    refreshing ??= refreshTokens().finally(() => {
      refreshing = null;
    });
    if (await refreshing) res = await send(); // одна повторна спроба з новим токеном
  }
  if (res.status === 204) return null;
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError({ ...payload, status: res.status });
  return payload;
}
// #endregion

export async function login(email, password) {
  const { data } = await apiFetch("/auth/login", { method: "POST", body: { email, password } });
  store(data);
  return data.user;
}

export async function logout() {
  const refreshToken = session.refreshToken;
  store(null);
  if (refreshToken) {
    await apiFetch("/auth/logout", { method: "POST", body: { refreshToken } }).catch(() => {});
  }
}

// Відновлення сеансу після перезавантаження сторінки: токен оновлення з sessionStorage
export async function restoreSession() {
  if (!session.refreshToken) return null;
  if (!(await refreshTokens())) return null;
  return session.user;
}

// Для тестів: скидання стану модуля
export function _reset() {
  accessToken = null;
  refreshing = null;
  session.user = null;
}
export function _setAccessToken(token) {
  accessToken = token;
}
