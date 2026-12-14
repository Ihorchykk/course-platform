// Модульні тести потокового розбору і формування CSV (ЛР2)
import { describe, it, expect } from "vitest";
import { Readable, Writable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { csvParse } from "../../src/csv/parse.js";
import { csvStringify, escapeCell } from "../../src/csv/stringify.js";

async function parse(chunks, options) {
  const rows = [];
  await pipeline(Readable.from(chunks), csvParse(options), new Writable({
    objectMode: true,
    write(row, _e, cb) { rows.push(row); cb(); },
  }));
  return rows;
}

describe("csvParse()", () => {
  it("розбирає лапки, подвоєні лапки, роздільник і переведення рядка в полі", async () => {
    const rows = await parse([Buffer.from('name,note\r\n"Іван ""молодший""","a,b\nc"\r\n')]);
    expect(rows[0].record).toEqual({ name: 'Іван "молодший"', note: "a,b\nc" });
  });

  it("не пошкоджує багатобайтовий символ на межі фрагментів", async () => {
    const bytes = Buffer.from("name\nІван\n", "utf8");
    const cut = bytes.indexOf(Buffer.from("І", "utf8")) + 1; // середина символу «І»
    const rows = await parse([bytes.subarray(0, cut), bytes.subarray(cut)]);
    expect(rows[0].record).toEqual({ name: "Іван" });
  });

  it("підтримує табуляцію (варіант 3), порожні клітинки і BOM", async () => {
    const rows = await parse([Buffer.from("﻿studentId\tgrade\r\n1\t\r\n")], { delimiter: "\t" });
    expect(rows).toEqual([{ line: 2, record: { studentId: "1", grade: "" }, columnsMismatch: false }]);
  });

  it("позначає рядок з іншою кількістю значень", async () => {
    const rows = await parse([Buffer.from("a,b\n1,2,3\n")]);
    expect(rows[0].columnsMismatch).toBe(true);
  });

  it("повідомляє про незакриті лапки", async () => {
    await expect(parse([Buffer.from('a\n"broken\n')])).rejects.toThrow(/незакриті лапки в рядку 2/);
  });
});

describe("csvStringify()", () => {
  it("екранує поля за RFC 4180 і додає BOM", async () => {
    const out = [];
    await pipeline(Readable.from([{ a: 'x"y', b: "1,2" }]), csvStringify({ columns: ["a", "b"], bom: true }),
      new Writable({ write(c, _e, cb) { out.push(String(c)); cb(); } }));
    expect(out.join("")).toBe('﻿a,b\r\n"x""y","1,2"\r\n');
    expect(escapeCell(null)).toBe("");
  });
});
