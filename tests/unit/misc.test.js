// Модульні тести: типи полів (number, enum, array), відображення помилок БД, форматування
import { describe, it, expect } from "vitest";
import { checkValue, coerceValue } from "../../src/models/schemas.js";
import { fieldSchema } from "../../src/http/schemas.js";
import { mapDbError } from "../../src/db/dbErrors.js";
import { formatTable, formatStats } from "../../src/utils/format.js";
import { escapeCell } from "../../src/csv/stringify.js";
import { resolveDelimiter } from "../../src/csv/parse.js";

const enumRule = { type: "enum", values: ["lecture", "lab"] };
const arrayRule = { type: "array", items: { type: "string", min: 2 }, max: 3 };
const numberRule = { type: "number", min: 1, max: 5 };

describe("типи полів boolean / number / enum / array", () => {
  it("checkValue перевіряє значення кожного типу", () => {
    expect(checkValue("lab", enumRule)).toBeNull();
    expect(checkValue("online", enumRule)).toBe("допустимі значення: lecture, lab");
    expect(checkValue(4.5, numberRule)).toBeNull();
    expect(checkValue(7, numberRule)).toBe("не більше 5");
    expect(checkValue(["ab", "cd"], arrayRule)).toBeNull();
    expect(checkValue(["ab", "ab"], arrayRule)).toBe("елементи масиву повторюються");
    expect(checkValue(["a"], arrayRule)).toBe("елемент [0]: мінімум 2 символи");
    expect(checkValue("x", arrayRule)).toBe("очікується масив");
  });

  it("coerceValue перетворює рядки CLI/CSV", () => {
    expect(coerceValue("4,5", numberRule)).toBe(4.5);
    expect(coerceValue("ab,cd", arrayRule)).toEqual(["ab", "cd"]);
    expect(coerceValue('["ab"]', arrayRule)).toEqual(["ab"]);
    expect(coerceValue("ні", { type: "boolean" })).toBe(false);
  });

  it("схеми zod будуються для тих самих типів", () => {
    expect(fieldSchema({ ...enumRule, required: true }).safeParse("lab").success).toBe(true);
    expect(fieldSchema({ ...arrayRule, required: true }).safeParse(["ab", "ab"]).success).toBe(false);
    expect(fieldSchema({ ...numberRule, required: true }).safeParse(0).success).toBe(false);
    expect(fieldSchema({ type: "boolean" }).safeParse(undefined).success).toBe(true);
    expect(() => fieldSchema({ type: "xml" })).toThrow();
  });
});

describe("mapDbError()", () => {
  const err = (code, message) => Object.assign(new Error(message), { code });
  it("перетворює помилки обмежень SQLite на помилки предметної області", () => {
    expect(mapDbError(err("SQLITE_CONSTRAINT_UNIQUE", "UNIQUE constraint failed: index 'ux_courses_code'")).details)
      .toEqual(["code: значення вже існує"]);
    expect(mapDbError(err("SQLITE_CONSTRAINT_UNIQUE", "UNIQUE constraint failed: enrollments.studentId, enrollments.courseId")).details)
      .toEqual(["студент уже записаний на цей курс"]);
    expect(mapDbError(err("SQLITE_CONSTRAINT_TRIGGER", "course_full")).details)
      .toEqual(["курс заповнений: немає вільних місць"]);
    expect(mapDbError(err("SQLITE_CONSTRAINT_FOREIGNKEY", "FOREIGN KEY")).code).toBe("CONFLICT");
    expect(mapDbError(err("SQLITE_CONSTRAINT_CHECK", "CHECK")).code).toBe("VALIDATION");
    const other = new Error("x");
    expect(mapDbError(other)).toBe(other);
  });
});

describe("форматування", () => {
  it("formatTable вирівнює колонки і показує boolean українською", () => {
    const text = formatTable([{ id: 1, scholarship: true, grade: null }]);
    expect(text.split("\n")[2]).toBe("1  │ так         │ –    ");
    expect(formatTable([])).toBe("(немає записів)");
  });

  it("formatStats містить частку записів без оцінки", () => {
    const text = formatStats({
      counts: { courses: 1 }, avgCredits: 5, avgGrade: null,
      ungradedShare: { ungraded: 1, total: 2, pct: 50 }, perCourse: [],
    });
    expect(text).toContain("Частка записів без оцінки: 50 % (1 з 2)");
  });

  it("escapeCell і resolveDelimiter", () => {
    expect(escapeCell(" a")).toBe('" a"');
    expect(escapeCell(["a", "b"])).toBe("a|b");
    expect(resolveDelimiter("tab")).toBe("\t");
    expect(() => resolveDelimiter('"')).toThrow(/роздільник/);
  });
});
