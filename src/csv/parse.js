// Потоковий розбір CSV за RFC 4180 (скінченний автомат у потоці Transform).
// Стан автомата зберігається між викликами transform(), тому межі фрагментів
// (зокрема посередині багатобайтового символу UTF-8) не впливають на результат
import { Transform } from "node:stream";
import { StringDecoder } from "node:string_decoder";
import { AppError } from "../utils/errors.js";

export function csvParse({ delimiter = ",", header = true } = {}) {
  const decoder = new StringDecoder("utf8"); // не розриває багатобайтові символи
  let field = "";
  let row = [];
  let inQuotes = false;
  let quoteInQuotes = false; // у лапках трапилася " : кінець поля або ""
  let columns = null;
  let line = 1;
  let rowStart = 1;
  let started = false;

  function finishRow(stream) {
    row.push(field);
    field = "";
    const values = row;
    row = [];
    if (values.length === 1 && values[0] === "") return; // порожній рядок
    if (header && columns === null) {
      columns = values.map((name) => name.trim());
      return;
    }
    const record = header
      ? Object.fromEntries(columns.map((name, i) => [name, values[i] ?? ""]))
      : values;
    const columnsMismatch = header && values.length !== columns.length;
    stream.push({ line: rowStart, record, columnsMismatch });
  }

  function consume(text, stream) {
    for (const ch of text) {
      if (inQuotes) {
        if (quoteInQuotes) {
          quoteInQuotes = false;
          if (ch === '"') { field += '"'; continue; }
          inQuotes = false; // попередня " закрила поле, символ обробляється нижче
        } else if (ch === '"') {
          quoteInQuotes = true;
          continue;
        } else {
          if (ch === "\n") line += 1;
          field += ch;
          continue;
        }
      }
      if (ch === '"' && field === "") {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(field);
        field = "";
      } else if (ch === "\n") {
        finishRow(stream);
        line += 1;
        rowStart = line;
      } else if (ch !== "\r") {
        field += ch;
      }
    }
  }

  return new Transform({
    readableObjectMode: true,
    transform(chunk, _encoding, callback) {
      let text = decoder.write(chunk);
      if (!started && text.length > 0) {
        started = true;
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // BOM
      }
      consume(text, this);
      callback();
    },
    flush(callback) {
      consume(decoder.end(), this);
      if (quoteInQuotes) inQuotes = false;
      if (inQuotes) {
        const message = `CSV: незакриті лапки в рядку ${rowStart}`;
        callback(new AppError(message, { exitCode: 3, code: "VALIDATION" }));
        return;
      }
      if (field !== "" || row.length > 0) finishRow(this);
      callback();
    },
  });
}

// Назви роздільників для CLI: --delimiter tab | comma | semicolon | pipe | <символ>
export function resolveDelimiter(value, fallback = ",") {
  if (value === undefined) return fallback;
  const named = { tab: "\t", "\\t": "\t", comma: ",", semicolon: ";", pipe: "|" };
  const d = named[value] ?? value;
  if (d.length !== 1 || d === '"' || d === "\n" || d === "\r") {
    throw new AppError(`Некоректний роздільник CSV: "${value}"`, { exitCode: 2, code: "USAGE" });
  }
  return d;
}
