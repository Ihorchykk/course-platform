// Модульні тести фільтрації і сортування (ЛР1, завдання 6–7)
import { describe, it, expect } from "vitest";
import { parseCondition, matchesAll, parseSort, compareBy } from "../../src/services/query.js";

describe("parseCondition()", () => {
  it("розпізнає оператори порівняння", () => {
    expect(parseCondition("courses", "credits>=4")).toEqual({ field: "credits", op: ">=", value: 4 });
    expect(parseCondition("courses", "semester!=1")).toEqual({ field: "semester", op: "!=", value: 1 });
    expect(parseCondition("courses", "title~=бази")).toEqual({ field: "title", op: "~=", value: "бази" });
    expect(parseCondition("enrollments", "grade=null")).toEqual({ field: "grade", op: "=", value: null });
  });

  it("відхиляє невідоме поле", () => {
    expect(() => parseCondition("courses", "foo=1")).toThrow(/невідоме поле/);
  });
});

describe("matchesAll()", () => {
  const items = [
    { id: 1, title: "Бази даних", credits: 5, grade: null },
    { id: 2, title: "Веб-технології", credits: 4, grade: 80 },
  ];
  it("поєднує умови логічним «і» і шукає входження без урахування регістру", () => {
    const conditions = [parseCondition("courses", "credits>=4"), parseCondition("courses", "title~=БАЗИ")];
    expect(items.filter((x) => matchesAll(x, conditions)).map((x) => x.id)).toEqual([1]);
  });
});

describe("parseSort() і compareBy()", () => {
  it("сортує за кількома полями, мінус – спадання", () => {
    const rows = [
      { id: 1, semester: 2, credits: 4 },
      { id: 2, semester: 1, credits: 5 },
      { id: 3, semester: 2, credits: 6 },
    ];
    const keys = parseSort("courses", "semester,-credits");
    expect(rows.toSorted(compareBy(keys)).map((r) => r.id)).toEqual([2, 3, 1]);
  });

  it("враховує українську абетку (І після И, Є після Е)", () => {
    const rows = ["Іваненко", "Ємець", "Гнатюк", "Ковальчук", "Ґудзь", "Ейсмонт"]
      .map((fullName, id) => ({ id, fullName }));
    const sorted = rows.toSorted(compareBy(parseSort("students", "fullName"))).map((r) => r.fullName);
    expect(sorted).toEqual(["Гнатюк", "Ґудзь", "Ейсмонт", "Ємець", "Іваненко", "Ковальчук"]);
  });
});
