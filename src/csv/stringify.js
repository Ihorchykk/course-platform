// Формування CSV за RFC 4180: записи розділяються CRLF, поле з роздільником,
// лапками або переведенням рядка береться в лапки, лапки всередині подвоюються
import { Transform } from "node:stream";

export function escapeCell(value, delimiter = ",") {
  if (value === null || value === undefined) return "";
  const text = Array.isArray(value) ? value.join("|") : String(value);
  const needsQuotes = text.includes(delimiter) || /["\r\n]/.test(text)
    || text !== text.trim();
  return needsQuotes ? `"${text.replaceAll('"', '""')}"` : text;
}

// columns – порядок колонок; bom – додати BOM для коректного відкриття в Excel
export function csvStringify({ columns, delimiter = ",", bom = false } = {}) {
  let first = true;
  const line = (cells) => `${cells.map((c) => escapeCell(c, delimiter)).join(delimiter)}\r\n`;
  return new Transform({
    writableObjectMode: true,
    transform(record, _encoding, callback) {
      let out = "";
      if (first) {
        first = false;
        if (bom) out += "﻿";
        out += line(columns);
      }
      out += line(columns.map((c) => record[c]));
      callback(null, out);
    },
    flush(callback) {
      // порожній набір даних – лише заголовок
      if (first) callback(null, `${bom ? "﻿" : ""}${line(columns)}`);
      else callback();
    },
  });
}
