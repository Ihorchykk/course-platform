// @vitest-environment jsdom
// ЛР5, завдання 9: п'ять паралельних запитів з відповіддю 401 виконують
// лише один запит оновлення токена (спільний проміс refreshing)
import { describe, it, expect, vi, beforeEach } from "vitest";
import { apiFetch, ApiError, _reset, _setAccessToken } from "../../client/src/api.js";
import { h, fieldErrors } from "../../client/src/dom.js";

const json = (status, body) => new Response(body === undefined ? null : JSON.stringify(body), {
  status, headers: { "Content-Type": "application/json" },
});

beforeEach(() => {
  _reset();
  sessionStorage.clear();
});

describe("apiFetch()", () => {
  it("виконує лише одне оновлення токена для п'яти паралельних запитів з 401", async () => {
    sessionStorage.setItem("course-platform.refresh", "refresh-token-old-0123456789");
    _setAccessToken("expired");
    let refreshCalls = 0;
    globalThis.fetch = vi.fn(async (url, init) => {
      if (url === "/api/auth/refresh") {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 10));
        return json(200, { data: { accessToken: "fresh", refreshToken: "refresh-token-new-0123456789", user: { id: 1, role: "admin" } } });
      }
      return init.headers.Authorization === "Bearer fresh" ? json(200, { data: url }) : json(401, { title: "401" });
    });
    const results = await Promise.all([1, 2, 3, 4, 5].map((i) => apiFetch(`/courses/${i}`)));
    expect(refreshCalls).toBe(1);
    expect(results.map((r) => r.data)).toEqual([1, 2, 3, 4, 5].map((i) => `/api/courses/${i}`));
    expect(sessionStorage.getItem("course-platform.refresh")).toBe("refresh-token-new-0123456789");
  });

  it("перетворює відповідь RFC 9457 на ApiError з переліком помилок", async () => {
    globalThis.fetch = vi.fn(async () => json(422, { detail: "Дані не пройшли перевірку", errors: ["grade: не більше 100"] }));
    const err = await apiFetch("/enrollments", { method: "POST", body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(422);
    expect(fieldErrors(err).byField).toEqual({ grade: ["не більше 100"] });
  });
});

describe("h() – захист від XSS", () => {
  it("додає дані як текст, а не як розмітку", () => {
    const cell = h("td", {}, "<img src=x onerror=alert(1)>");
    expect(cell.querySelector("img")).toBeNull();
    expect(cell.textContent).toBe("<img src=x onerror=alert(1)>");
  });
});
