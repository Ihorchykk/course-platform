// Модульні тести декларативної валідації (поля варіанта 3: hours, scholarship)
import { describe, it, expect } from "vitest";
import { validate, coerce, coerceValue, normalize } from "../../src/models/schemas.js";

const course = {
  code: "TRPP-301", title: "Технології", credits: 5, semester: 5, teacherId: 1, maxStudents: 30, hours: 150,
};

describe("validate()", () => {
  it("приймає коректний курс", () => {
    expect(validate("courses", course)).toEqual([]);
  });

  it("перевіряє межі поля варіанта hours (30–240)", () => {
    expect(validate("courses", { ...course, hours: 20 })).toEqual(["hours: не менше 30"]);
    expect(validate("courses", { ...course, hours: 300 })).toEqual(["hours: не більше 240"]);
  });

  it("вимагає boolean для scholarship", () => {
    const student = { fullName: "Тест Тестович", email: "t@x.ua", group: "КН-31", year: 3, scholarship: "так" };
    expect(validate("students", student)).toEqual(["scholarship: очікується true або false"]);
  });

  it("повідомляє про обов'язкові і невідомі поля", () => {
    const errors = validate("courses", { code: "AB-123", extra: 1 });
    expect(errors).toContain("title: обов'язкове поле");
    expect(errors).toContain("extra: невідоме поле");
  });

  it("у режимі partial перевіряє лише передані поля", () => {
    expect(validate("courses", { credits: 11 }, { partial: true })).toEqual(["credits: не більше 10"]);
    expect(validate("courses", { title: "Нова назва" }, { partial: true })).toEqual([]);
  });

  it("відхиляє неіснуючу дату", () => {
    const e = { studentId: 1, courseId: 1, enrolledAt: "2026-02-30", grade: null };
    expect(validate("enrollments", e)).toEqual(["enrolledAt: очікується дата у форматі YYYY-MM-DD"]);
  });

  it("дозволяє null лише для nullable-полів", () => {
    expect(validate("enrollments", { grade: null }, { partial: true })).toEqual([]);
    expect(validate("courses", { title: null }, { partial: true })).toEqual(["title: значення null не дозволене"]);
  });
});

describe("coerce()", () => {
  it("перетворює рядки CLI за типами полів", () => {
    expect(coerce("students", { year: "3", scholarship: "true" })).toEqual({ year: 3, scholarship: true });
    expect(coerce("enrollments", { grade: "null" })).toEqual({ grade: null });
  });

  it("залишає некоректне значення рядком, щоб validate повідомила про помилку", () => {
    expect(coerceValue("abc", { type: "integer" })).toBe("abc");
    expect(coerceValue("може", { type: "boolean" })).toBe("може");
  });

  it("normalize підставляє null для незаданих nullable-полів", () => {
    expect(normalize("enrollments", { studentId: 1, courseId: 2, enrolledAt: "2026-09-01" }))
      .toEqual({ studentId: 1, courseId: 2, enrolledAt: "2026-09-01", grade: null });
  });
});
